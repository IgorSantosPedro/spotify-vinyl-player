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
  const volumeInitialized = useRef(false)
  const [queue, setQueue] = useState<SpotifyTrack[]>([])
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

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
      setPlayback(state)
      if (!volumeInitialized.current && state?.volume_percent != null) {
        setVolumeState(state.volume_percent)
        volumeInitialized.current = true
      }
      setError(null)
    } catch (e) {
      if (e instanceof Error) setError(e.message)
    }
  }, [])

  useEffect(() => {
    setRepeatMode('off').catch(() => {})
    Promise.all([fetchPlayback(), fetchQueue()]).finally(() => setLoading(false))
    timerRef.current = setInterval(() => {
      fetchPlayback()
      fetchQueue()
    }, 5000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [fetchPlayback, fetchQueue])

  useEffect(() => {
    getPlaylists().then(setPlaylists).catch(() => {})
  }, [])

  const refresh = useCallback(() => {
    setTimeout(() => { fetchPlayback(); fetchQueue() }, 600)
  }, [fetchPlayback, fetchQueue])

  const togglePlay = useCallback(async () => {
    if (!playback) return
    try {
      if (playback.is_playing) await pause()
      else await play()
      setTimeout(fetchPlayback, 400)
    } catch (e) {
      if (e instanceof Error) setError(e.message)
    }
  }, [playback, fetchPlayback])

  const next = useCallback(async () => {
    try { await skipNext(); refresh() }
    catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  const prev = useCallback(async () => {
    try { await skipPrev(); refresh() }
    catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  const changeVolume = useCallback(async (vol: number) => {
    setVolumeState(vol)
    try { await setVolume(vol) } catch { /* free accounts */ }
  }, [])

  const playTrack = useCallback(async (track: SpotifyTrack) => {
    try { await play({ uris: [track.uri] }); refresh() }
    catch (e) { if (e instanceof Error) setError(e.message) }
  }, [refresh])

  const playFromQueue = useCallback(async (track: SpotifyTrack, remaining: SpotifyTrack[]) => {
    try {
      const uris = [track.uri, ...remaining.map(t => t.uri)]
      await play({ uris })
      refresh()
    } catch (e) {
      if (e instanceof Error) setError(e.message)
    }
  }, [refresh])

  const playFromContext = useCallback(async (contextUri: string, position: number) => {
    try {
      await play({ context_uri: contextUri, offset: { position } })
      refresh()
    } catch (e) {
      if (e instanceof Error) setError(e.message)
    }
  }, [refresh])

  return {
    playback,
    volume,
    queue,
    playlists,
    loading,
    error,
    togglePlay,
    next,
    prev,
    changeVolume,
    playTrack,
    playFromQueue,
    playFromContext,
  }
}
