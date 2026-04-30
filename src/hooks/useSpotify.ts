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
  setShuffle,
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
  const audioCtxRef = useRef<AudioContext | null>(null)
  const suppressStateUntilRef = useRef(0)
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

  // ── AudioContext keepalive ────────────────────────────────────────────────

  useEffect(() => {
    const ctx = new AudioContext()
    ctx.onstatechange = () => console.log('[Vinyl] AudioCtx state →', ctx.state, new Date().toISOString())
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    gain.gain.value = 0.0001 // non-zero prevents Chrome from treating as silent
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = 100
    osc.start()
    audioCtxRef.current = ctx
    const id = setInterval(() => ctx.resume().catch(() => {}), 2000)
    return () => { clearInterval(id); osc.stop(); ctx.close().catch(() => {}); audioCtxRef.current = null }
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

  // ── Volume + AudioContext keepalive (every 3s) ────────────────────────────

  useEffect(() => {
    const id = setInterval(async () => {
      if (!playerRef.current || !sdkActiveRef.current) return
      try {
        // activateElement() após primeira ativação do usuário mantém o
        // AudioContext interno do SDK acordado sem precisar de novo gesto.
        playerRef.current.activateElement?.()
        audioCtxRef.current?.resume().catch(() => {})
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
      console.log('[Vinyl] SDK ready', { device_id, isReconnect }, new Date().toISOString())

      player.activateElement?.()
      audioCtxRef.current?.resume().catch(() => {})
      setError(null)

      if (isReconnect && sdkProgressRef.current.playing) {
        await play(undefined, device_id).catch(() => {})
        playerRef.current?.setVolume(volumeRef.current / 100).catch(() => {})
      }

      setTimeout(() => setLoading(false), 1200)
    })

    player.addListener('not_ready', () => {
      console.error('[Vinyl] SDK not_ready', new Date().toISOString())
      sdkActiveRef.current = false
      setError('Reconectando ao Spotify…')
    })

    player.addListener('player_state_changed', (data) => {
      const state = data as SDKState | null
      if (!state) return
      console.log('[Vinyl] state_changed', {
        paused: state.paused,
        pos: Math.round(state.position / 1000) + 's',
        track: state.track_window.current_track.name,
      }, new Date().toISOString())

      // Suprimir apenas estados de carregamento (position < 1s) dentro da janela.
      // Eventos de play/pause com position estável passam normalmente.
      if (Date.now() < suppressStateUntilRef.current && state.position < 1000) return

      const newId = state.track_window.current_track.id
      const isTrackChange = newId !== currentTrackIdRef.current
      const debounceMs = isTrackChange ? 3500 : 50

      if (stateDebounceRef.current) clearTimeout(stateDebounceRef.current)
      stateDebounceRef.current = setTimeout(() => {
        const wasTrackChange = newId !== currentTrackIdRef.current
        currentTrackIdRef.current = newId
        sdkProgressRef.current = { position: state.position, ts: Date.now(), playing: !state.paused }
        setPlayback(sdkToPlayback(state, volumeRef.current))
        if (wasTrackChange) {
          playerRef.current?.setVolume(volumeRef.current / 100).catch(() => {})
        }
        setLoading(false)
        setError(null)
      }, debounceMs)
    })

    player.addListener('account_error', () => {
      console.error('[Vinyl] account_error', new Date().toISOString())
      setError('Spotify Premium necessário para reprodução no navegador.')
      sdkActiveRef.current = false
      setLoading(false)
    })

    player.addListener('initialization_error', (data) => {
      console.error('[Vinyl] initialization_error', data, new Date().toISOString())
      sdkActiveRef.current = false
      setLoading(false)
    })
    player.addListener('authentication_error', (data) => {
      console.error('[Vinyl] authentication_error', data, new Date().toISOString())
      setError('Erro de autenticação — tente relogar')
      sdkActiveRef.current = false
    })
    player.addListener('playback_error', (data) => {
      console.error('[Vinyl] playback_error', data, new Date().toISOString())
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

  // MediaSession: informa ao Chrome que há mídia ativa → previne suspensão
  useEffect(() => {
    if (!playback?.item || !('mediaSession' in navigator)) return
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: playback.item.name,
        artist: playback.item.artists.map(a => a.name).join(', '),
        album: playback.item.album.name,
        artwork: playback.item.album.images.map(img => ({ src: img.url, sizes: '640x640', type: 'image/jpeg' })),
      })
      navigator.mediaSession.playbackState = playback.is_playing ? 'playing' : 'paused'
    } catch { /* not supported */ }
  }, [playback])

  const refreshQueue = useCallback(() => {
    setTimeout(fetchQueue, 800)
  }, [fetchQueue])

  // ── Controls ──────────────────────────────────────────────────────────────

  const activate = () => {
    playerRef.current?.activateElement?.()
    audioCtxRef.current?.resume().catch(() => {})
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
    suppressStateUntilRef.current = Date.now() + 3000
    try {
      // Desativar shuffle antes de iniciar para evitar saltos inesperados de faixa
      await setShuffle(false).catch(() => {})
      await play(
        { context_uri: contextUri, offset: { position }, position_ms: 0 },
        deviceIdRef.current ?? undefined
      )
      refreshQueue()
      // Buscar estado estável após janela de supressão e reaplicar volume
      setTimeout(async () => {
        const state = await playerRef.current?.getCurrentState()
        if (state) {
          currentTrackIdRef.current = state.track_window.current_track.id
          sdkProgressRef.current = { position: state.position, ts: Date.now(), playing: !state.paused }
          setPlayback(sdkToPlayback(state, volumeRef.current))
          playerRef.current?.setVolume(volumeRef.current / 100).catch(() => {})
          setError(null)
        }
      }, 3200)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue])

  return {
    playback, volume, queue, playlists, loading, error,
    togglePlay, next, prev, changeVolume, playTrack, playFromQueue, playFromContext,
  }
}
