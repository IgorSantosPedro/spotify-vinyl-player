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
  transferPlayback,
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
      duration_ms: t.duration_ms,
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

  const setVolume_ = (v: number) => {
    setVolumeState(v)
    volumeRef.current = v
  }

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
      deviceIdRef.current = device_id
      sdkActiveRef.current = true
      await transferPlayback(device_id).catch(() => {})
      // Se nada estiver tocando, o state_changed não dispara — remove o loading
      setTimeout(() => setLoading(false), 1500)
    })

    player.addListener('not_ready', () => {
      sdkActiveRef.current = false
    })

    player.addListener('player_state_changed', (data) => {
      const state = data as SDKState | null
      if (!state) return
      setPlayback(sdkToPlayback(state, volumeRef.current))
      setLoading(false)
      setError(null)
    })

    player.addListener('account_error', () => {
      setError('Spotify Premium necessário para reprodução no navegador.')
      sdkActiveRef.current = false
      setLoading(false)
    })

    player.addListener('initialization_error', () => { sdkActiveRef.current = false })
    player.addListener('authentication_error', () => { sdkActiveRef.current = false })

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

  // ── API polling (fila + fallback de estado) ───────────────────────────────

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
    setRepeatMode('off').catch(() => {})
    Promise.all([fetchPlayback(), fetchQueue()]).finally(() => {
      if (!sdkActiveRef.current) setLoading(false)
    })
    timerRef.current = setInterval(() => { fetchPlayback(); fetchQueue() }, 5000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [fetchPlayback, fetchQueue])

  useEffect(() => {
    getPlaylists().then(setPlaylists).catch(() => {})
  }, [])

  const refresh = useCallback(() => {
    setTimeout(() => { fetchPlayback(); fetchQueue() }, 600)
  }, [fetchPlayback, fetchQueue])

  // ── Controls ──────────────────────────────────────────────────────────────

  const togglePlay = useCallback(async () => {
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
    try {
      if (playerRef.current && sdkActiveRef.current) {
        await playerRef.current.nextTrack()
        setTimeout(fetchQueue, 800)
      } else {
        await skipNext(); refresh()
      }
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh, fetchQueue])

  const prev = useCallback(async () => {
    try {
      if (playerRef.current && sdkActiveRef.current) {
        await playerRef.current.previousTrack()
      } else {
        await skipPrev(); refresh()
      }
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  const changeVolume = useCallback(async (vol: number) => {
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
    try {
      await play({ uris: [track.uri] }, deviceIdRef.current ?? undefined)
      refresh()
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  const playFromQueue = useCallback(async (track: SpotifyTrack, remaining: SpotifyTrack[]) => {
    try {
      await play({ uris: [track.uri, ...remaining.map(t => t.uri)] }, deviceIdRef.current ?? undefined)
      refresh()
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  const playFromContext = useCallback(async (contextUri: string, position: number) => {
    try {
      await play({ context_uri: contextUri, offset: { position } }, deviceIdRef.current ?? undefined)
      refresh()
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  return {
    playback, volume, queue, playlists, loading, error,
    togglePlay, next, prev, changeVolume, playTrack, playFromQueue, playFromContext,
  }
}
