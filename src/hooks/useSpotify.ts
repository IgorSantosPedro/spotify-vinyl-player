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

export function useSpotify() {
  const [playback, setPlayback] = useState<PlaybackState | null>(null)
  const [volume, setVolumeState] = useState(50)
  const [queue, setQueue] = useState<SpotifyTrack[]>([])
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const volumeRef = useRef(50)
  const volumeInitialized = useRef(false)

  // Tracks last known position for smooth progress interpolation between polls
  const progressRef = useRef({ position: 0, ts: 0, playing: false })

  const setVolume_ = (v: number) => {
    setVolumeState(v)
    volumeRef.current = v
  }

  // ── Smooth progress timer (interpolates between 5s API polls) ─────────────

  useEffect(() => {
    const id = setInterval(() => {
      if (!progressRef.current.playing) return
      const elapsed = Date.now() - progressRef.current.ts
      const pos = progressRef.current.position + elapsed
      setPlayback(p => p?.is_playing ? { ...p, progress_ms: pos } : p)
    }, 500)
    return () => clearInterval(id)
  }, [])

  // ── API fetchers ──────────────────────────────────────────────────────────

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
    try {
      const state = await getPlayback()
      if (state) {
        progressRef.current = {
          position: state.progress_ms,
          ts: Date.now(),
          playing: state.is_playing,
        }
      }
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
    Promise.all([fetchPlayback(), fetchQueue()]).finally(() => setLoading(false))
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

  const togglePlay = useCallback(async () => {
    try {
      if (!playback) return
      if (playback.is_playing) await pause()
      else await play()
      setTimeout(fetchPlayback, 400)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [playback, fetchPlayback])

  const next = useCallback(async () => {
    try {
      await skipNext()
      refreshQueue()
      setTimeout(fetchPlayback, 600)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue, fetchPlayback])

  const prev = useCallback(async () => {
    try {
      await skipPrev()
      setTimeout(fetchPlayback, 600)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [fetchPlayback])

  const changeVolume = useCallback(async (vol: number) => {
    setVolume_(vol)
    try {
      await setVolume(vol)
    } catch { /* ignore */ }
  }, [])

  const playTrack = useCallback(async (track: SpotifyTrack) => {
    try {
      await play({ uris: [track.uri] })
      refreshQueue()
      setTimeout(fetchPlayback, 600)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue, fetchPlayback])

  const playFromQueue = useCallback(async (track: SpotifyTrack, remaining: SpotifyTrack[]) => {
    try {
      await play({ uris: [track.uri, ...remaining.map(t => t.uri)] })
      refreshQueue()
      setTimeout(fetchPlayback, 600)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue, fetchPlayback])

  const playFromContext = useCallback(async (contextUri: string, position: number) => {
    try {
      await play({ context_uri: contextUri, offset: { position }, position_ms: 0 })
      refreshQueue()
      setTimeout(fetchPlayback, 1500)
    } catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refreshQueue, fetchPlayback])

  return {
    playback, volume, queue, playlists, loading, error,
    togglePlay, next, prev, changeVolume, playTrack, playFromQueue, playFromContext,
  }
}
