import { useState, useEffect, useCallback, useRef } from 'react'
import {
  getPlayback,
  getQueue,
  play,
  pause,
  skipNext,
  skipPrev,
  setVolume,
  getPlaylists,
  setRepeatMode,
  type PlaybackState,
  type SpotifyPlaylist,
  type SpotifyTrack,
} from '../lib/spotify'
import { getToken } from '../lib/spotify'

// ── SDK types ─────────────────────────────────────────────────────────────────

interface SDKTrack {
  id: string
  uri: string
  name: string
  duration_ms: number
  artists: { uri: string; name: string }[]
  album: { uri: string; name: string; images: { url: string }[] }
}

interface SDKState {
  paused: boolean
  position: number
  context: { uri: string } | null
  track_window: { current_track: SDKTrack }
}

interface SDKPlayer {
  connect(): Promise<boolean>
  disconnect(): void
  addListener(event: string, cb: (data: unknown) => void): void
  togglePlay(): Promise<void>
  nextTrack(): Promise<void>
  previousTrack(): Promise<void>
  setVolume(vol: number): Promise<void>
  getCurrentState(): Promise<SDKState | null>
  activateElement(): void
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady: () => void
    Spotify: {
      Player: new (o: {
        name: string
        getOAuthToken: (cb: (t: string) => void) => void
        volume?: number
      }) => SDKPlayer
    }
  }
}

// ── Map SDK state → PlaybackState ─────────────────────────────────────────────

function sdkToPlayback(state: SDKState, vol: number): PlaybackState {
  const t = state.track_window.current_track
  return {
    is_playing: !state.paused,
    progress_ms: state.position,
    volume_percent: vol,
    item: {
      id: t.id,
      uri: t.uri,
      name: t.name,
      duration_ms: t.duration_ms ?? 0,
      artists: t.artists.map(a => ({ id: a.uri.split(':')[2] ?? '', name: a.name })),
      album: {
        id: t.album.uri.split(':')[2] ?? '',
        name: t.album.name,
        images: t.album.images.map(img => ({ url: img.url, width: null, height: null })),
      },
    },
    context: state.context ? { type: 'playlist', uri: state.context.uri } : null,
  }
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useSpotify() {
  const [playback, setPlayback] = useState<PlaybackState | null>(null)
  const [volume, setVolumeState] = useState(50)
  const [queue, setQueue] = useState<SpotifyTrack[]>([])
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const volumeRef = useRef(50)
  const deviceIdRef = useRef<string | null>(null)
  const playerRef = useRef<SDKPlayer | null>(null)
  const sdkActiveRef = useRef(false)
  const volumeInitialized = useRef(false)
  const keepAliveRef = useRef<HTMLAudioElement | null>(null)
  const firstReadyRef = useRef(true)

  // Tracks real position+timestamp from last SDK event for smooth progress
  const sdkProgressRef = useRef({ position: 0, ts: 0, playing: false })

  // Debounce timer and last known track ID for player_state_changed
  const stateDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const currentTrackIdRef = useRef<string>('')

  const setVolume_ = (v: number) => {
    setVolumeState(v)
    volumeRef.current = v
  }

  // ── Silent audio keepalive (previne suspensão do AudioContext) ───────────
  // O Chrome suspende o AudioContext após alguns segundos sem um gesto de áudio.
  // Manter um <audio> silencioso em loop impede essa suspensão.

  useEffect(() => {
    const rate = 8000
    const samples = rate // 1 segundo de silêncio
    const buf = new ArrayBuffer(44 + samples)
    const v = new DataView(buf)
    const ws = (off: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)) }
    ws(0, 'RIFF'); v.setUint32(4, 36 + samples, true); ws(8, 'WAVE')
    ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
    v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
    ws(36, 'data'); v.setUint32(40, samples, true)
    for (let i = 0; i < samples; i++) v.setUint8(44 + i, 0x80) // silêncio em PCM 8-bit
    const url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
    const audio = new Audio(url)
    audio.loop = true
    audio.volume = 0
    keepAliveRef.current = audio
    return () => { audio.pause(); URL.revokeObjectURL(url); keepAliveRef.current = null }
  }, [])

  // ── Progress timer (advances progress_ms between SDK events) ─────────────

  useEffect(() => {
    const id = setInterval(() => {
      if (!sdkProgressRef.current.playing) return
      const elapsed = Date.now() - sdkProgressRef.current.ts
      const pos = sdkProgressRef.current.position + elapsed
      setPlayback(p => p?.is_playing ? { ...p, progress_ms: pos } : p)
    }, 500)
    return () => clearInterval(id)
  }, [])

  // ── Volume keepalive (re-apply volume via SDK every 3s) ───────────────────

  useEffect(() => {
    const id = setInterval(async () => {
      if (!playerRef.current || !sdkActiveRef.current) return
      try {
        const state = await playerRef.current.getCurrentState()
        if (!state) return
        await playerRef.current.setVolume(volumeRef.current / 100)
      } catch { /* ignore */ }
    }, 3000)
    return () => clearInterval(id)
  }, [])

  // ── SDK init ──────────────────────────────────────────────────────────────

  const initSDK = useCallback(async () => {
    const token = await getToken()
    if (!token || !window.Spotify) return

    const player = new window.Spotify.Player({
      name: 'Vinyl Player',
      getOAuthToken: async (cb) => { const t = await getToken(); if (t) cb(t) },
      volume: volumeRef.current / 100,
    })

    player.addListener('ready', async (data) => {
      const { device_id } = data as { device_id: string }
      const isReconnect = !firstReadyRef.current
      firstReadyRef.current = false
      deviceIdRef.current = device_id
      sdkActiveRef.current = true
      volumeInitialized.current = true

      if (isReconnect && sdkProgressRef.current.playing) {
        // SDK reconectou enquanto música estava tocando — retomar stream no novo device
        await play(undefined, device_id).catch(() => {})
        playerRef.current?.setVolume(volumeRef.current / 100).catch(() => {})
      }

      setTimeout(() => setLoading(false), 1200)
    })

    player.addListener('not_ready', () => {
      sdkActiveRef.current = false
    })

    player.addListener('player_state_changed', (data) => {
      const state = data as SDKState | null
      if (!state) return

      const newId = state.track_window.current_track.id
      const isTrackChange = newId !== currentTrackIdRef.current
      // Troca de faixa: debounce longo para Spotify terminar os estados intermediários.
      // Play/pause na mesma faixa: quase imediato.
      const debounceMs = isTrackChange ? 2000 : 50

      if (stateDebounceRef.current) clearTimeout(stateDebounceRef.current)
      stateDebounceRef.current = setTimeout(() => {
        const wasTrackChange = newId !== currentTrackIdRef.current
        currentTrackIdRef.current = newId
        sdkProgressRef.current = { position: state.position, ts: Date.now(), playing: !state.paused }
        setPlayback(sdkToPlayback(state, volumeRef.current))
        // SDK reseta o volume ao trocar de faixa — reaplicar
        if (wasTrackChange) {
          playerRef.current?.setVolume(volumeRef.current / 100).catch(() => {})
        }
        setLoading(false)
        setError(null)
      }, debounceMs)
    })

    player.addListener('account_error', () => {
      setError('Spotify Premium necessário para reprodução no navegador.')
      sdkActiveRef.current = false
      setLoading(false)
    })

    player.addListener('initialization_error', () => { sdkActiveRef.current = false; setLoading(false) })
    player.addListener('authentication_error', () => { sdkActiveRef.current = false })
    player.addListener('playback_error', (data) => {
      const { message } = data as { message: string }
      console.error('Spotify playback_error:', message)
    })

    await player.connect()
    playerRef.current = player
  }, [])

  useEffect(() => {
    if (window.Spotify) {
      initSDK()
    } else {
      window.onSpotifyWebPlaybackSDKReady = initSDK
    }
    return () => { playerRef.current?.disconnect() }
  }, [initSDK])

  // ── API polling (fila + fallback sem SDK) ─────────────────────────────────

  const fetchQueue = useCallback(async () => {
    try {
      const data = await getQueue()
      const seen = new Set<string>()
      const unique = (data?.queue ?? []).filter(t => {
        if (seen.has(t.id)) return false
        seen.add(t.id)
        return true
      })
      setQueue(unique.slice(0, 30))
    } catch { /* ignore */ }
  }, [])

  const fetchPlayback = useCallback(async () => {
    if (sdkActiveRef.current) return
    try {
      const state = await getPlayback()
      setPlayback(state)
      if (!volumeInitialized.current && state?.volume_percent != null) {
        setVolume_(state.volume_percent)
        volumeInitialized.current = true
      }
      setError(null)
    } catch (e) {
      if (e instanceof Error) setError(e.message)
    }
  }, [])

  useEffect(() => {
    setRepeatMode('context').catch(() => {})
    Promise.all([fetchPlayback(), fetchQueue()]).finally(() => {
      if (!sdkActiveRef.current) setLoading(false)
    })
    timerRef.current = setInterval(() => { fetchPlayback(); fetchQueue() }, 5000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [fetchPlayback, fetchQueue])

  useEffect(() => {
    getPlaylists().then(setPlaylists).catch(() => {})
  }, [])

  const refreshQueue = useCallback(() => {
    setTimeout(fetchQueue, 800)
  }, [fetchQueue])

  // ── Controls ──────────────────────────────────────────────────────────────

  const activate = () => {
    playerRef.current?.activateElement?.()
    keepAliveRef.current?.play().catch(() => {})
  }

  const togglePlay = useCallback(async () => {
    activate()
    try {
      if (playerRef.current && sdkActiveRef.current) {
        await playerRef.current.togglePlay()
      } else {
        if (!playback) return
        if (playback.is_playing) await pause()
        else await play()
        setTimeout(fetchPlayback, 400)
      }
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [playback, fetchPlayback])

  const next = useCallback(async () => {
    activate()
    try {
      if (playerRef.current && sdkActiveRef.current) {
        await playerRef.current.nextTrack()
        refreshQueue()
      } else {
        await skipNext(); refreshQueue()
      }
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue])

  const prev = useCallback(async () => {
    activate()
    try {
      if (playerRef.current && sdkActiveRef.current) {
        await playerRef.current.previousTrack()
      } else {
        await skipPrev()
      }
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [])

  const changeVolume = useCallback(async (vol: number) => {
    activate()
    setVolume_(vol)
    try {
      if (playerRef.current && sdkActiveRef.current) {
        await playerRef.current.setVolume(vol / 100)
      } else {
        await setVolume(vol)
      }
    } catch { /* ignore */ }
  }, [])

  const playTrack = useCallback(async (track: SpotifyTrack) => {
    activate()
    try {
      await play({ uris: [track.uri] }, deviceIdRef.current ?? undefined)
      refreshQueue()
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue])

  const playFromQueue = useCallback(async (track: SpotifyTrack, remaining: SpotifyTrack[]) => {
    activate()
    try {
      await play({ uris: [track.uri, ...remaining.map(t => t.uri)] }, deviceIdRef.current ?? undefined)
      refreshQueue()
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue])

  const playFromContext = useCallback(async (contextUri: string, position: number) => {
    activate()
    try {
      await play({ context_uri: contextUri, offset: { position } }, deviceIdRef.current ?? undefined)
      refreshQueue()
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue])

  return {
    playback, volume, queue, playlists, loading, error,
    togglePlay, next, prev, changeVolume, playTrack, playFromQueue, playFromContext,
  }
}
