const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string
const REDIRECT_URI = window.location.origin
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ')

function generateVerifier(length: number) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const arr = crypto.getRandomValues(new Uint8Array(length))
  return arr.reduce((acc, x) => acc + chars[x % chars.length], '')
}

async function generateChallenge(verifier: string) {
  const data = new TextEncoder().encode(verifier)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '')
}

export async function redirectToAuth() {
  const verifier = generateVerifier(128)
  const challenge = await generateChallenge(verifier)
  localStorage.setItem('pkce_verifier', verifier)

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })

  window.location.href = `https://accounts.spotify.com/authorize?${params}`
}

export async function exchangeCode(code: string) {
  const verifier = localStorage.getItem('pkce_verifier') ?? ''

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    }),
  })

  if (!res.ok) throw new Error('Token exchange failed')
  const data = await res.json()
  saveTokens(data)
}

function saveTokens(data: { access_token: string; refresh_token: string; expires_in: number }) {
  localStorage.setItem('sp_access_token', data.access_token)
  localStorage.setItem('sp_refresh_token', data.refresh_token)
  localStorage.setItem('sp_expiry', String(Date.now() + data.expires_in * 1000))
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = localStorage.getItem('sp_refresh_token')
  if (!refresh) return null

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: refresh,
    }),
  })

  if (!res.ok) {
    logout()
    return null
  }

  const data = await res.json()
  saveTokens(data)
  return data.access_token
}

export async function getToken(): Promise<string | null> {
  const token = localStorage.getItem('sp_access_token')
  const expiry = Number(localStorage.getItem('sp_expiry'))
  if (!token) return null
  if (Date.now() > expiry - 60_000) return refreshAccessToken()
  return token
}

export function isLoggedIn(): boolean {
  return !!localStorage.getItem('sp_access_token')
}

export function logout() {
  localStorage.removeItem('sp_access_token')
  localStorage.removeItem('sp_refresh_token')
  localStorage.removeItem('sp_expiry')
  localStorage.removeItem('pkce_verifier')
}

// ── API helpers ──────────────────────────────────────────────────────────────

async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T | null> {
  const token = await getToken()
  if (!token) throw new Error('Not authenticated')

  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })

  if (res.status === 204 || res.status === 202) return null

  if (!res.ok) {
    const text = await res.text()
    let message = `API ${res.status}`
    try {
      const e = JSON.parse(text) as { error?: { message?: string } }
      if (e?.error?.message) message = e.error.message
    } catch { /* not JSON */ }
    if (res.status === 404) message = 'Nenhum dispositivo ativo. Abra o Spotify em algum dispositivo primeiro.'
    throw new Error(message)
  }

  const ct = res.headers.get('content-type') ?? ''
  if (!ct.includes('application/json')) return null
  return res.json() as T
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface SpotifyImage {
  url: string
  width: number | null
  height: number | null
}

export interface SpotifyTrack {
  id: string
  uri: string
  name: string
  duration_ms: number
  artists: { id: string; name: string }[]
  album: { id: string; name: string; images: SpotifyImage[] }
}

export interface PlaybackState {
  is_playing: boolean
  progress_ms: number
  volume_percent: number
  item: SpotifyTrack | null
  context: { type: string; uri: string } | null
}

export interface SpotifyPlaylist {
  id: string
  uri: string
  name: string
  images: SpotifyImage[]
  tracks?: { total: number }
}

// ── Playback ─────────────────────────────────────────────────────────────────

export const getPlayback = () => api<PlaybackState>('/me/player?additional_types=track')

export const play = (body?: object, deviceId?: string) => {
  const path = deviceId ? `/me/player/play?device_id=${deviceId}` : '/me/player/play'
  return api(path, { method: 'PUT', body: body ? JSON.stringify(body) : undefined })
}

export const transferPlayback = (deviceId: string) =>
  api('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play: false }) })

export const pause = () => api('/me/player/pause', { method: 'PUT' })

export const skipNext = () => api('/me/player/next', { method: 'POST' })

export const skipPrev = () => api('/me/player/previous', { method: 'POST' })

export const setVolume = (pct: number) =>
  api(`/me/player/volume?volume_percent=${Math.round(Math.max(0, Math.min(100, pct)))}`, { method: 'PUT' })

export const setRepeatMode = (state: 'track' | 'context' | 'off') =>
  api(`/me/player/repeat?state=${state}`, { method: 'PUT' })

export const setShuffle = (state: boolean) =>
  api(`/me/player/shuffle?state=${state}`, { method: 'PUT' })

export const getQueue = () =>
  api<{ currently_playing: SpotifyTrack | null; queue: SpotifyTrack[] }>('/me/player/queue')

// ── Library ──────────────────────────────────────────────────────────────────

export async function getPlaylists(): Promise<SpotifyPlaylist[]> {
  const all: SpotifyPlaylist[] = []
  let path: string | null = '/me/playlists?limit=50'

  while (path) {
    const data = await api<{ items: SpotifyPlaylist[]; next: string | null }>(path)
    if (!data) break
    all.push(...data.items)
    path = data.next
      ? data.next.replace('https://api.spotify.com/v1', '')
      : null
  }

  return all
}

export async function getPlaylistTracks(playlistId: string): Promise<SpotifyTrack[]> {
  const data = await api<{ items: { track: SpotifyTrack | null }[] }>(
    `/playlists/${playlistId}/tracks?limit=100`
  )
  return (data?.items ?? []).map(i => i.track).filter((t): t is SpotifyTrack => !!t)
}
