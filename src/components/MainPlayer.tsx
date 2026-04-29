import { useState } from 'react'
import { useSpotify } from '../hooks/useSpotify'
import Vitrola from './Vitrola'
import Controls from './Controls'
import NavPanel from './NavPanel'
import QueueRow from './QueueRow'
import { logout } from '../lib/spotify'

function formatTime(ms: number) {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
    </svg>
  )
}

function CompressIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
    </svg>
  )
}

export default function MainPlayer() {
  const {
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
  } = useSpotify()

  const [focused, setFocused] = useState(false)

  const track = playback?.item ?? null
  const albumArt = track?.album.images[0]?.url
  const artists = track?.artists.map(a => a.name).join(', ')

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen" style={{ background: '#080808' }}>
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-10 h-10 rounded-full border-2 border-transparent animate-spin"
            style={{ borderTopColor: '#1DB954' }}
          />
          <span className="text-sm" style={{ color: '#555' }}>Conectando ao Spotify…</span>
        </div>
      </div>
    )
  }

  // ── Modo foco ────────────────────────────────────────────────────────────────
  if (focused) {
    return (
      <div
        className="flex flex-col items-center justify-center relative overflow-hidden"
        style={{ width: '100vw', height: '100vh', background: '#080808', gap: 20 }}
      >
        {/* Botão sair do foco */}
        <button
          onClick={() => setFocused(false)}
          className="absolute flex items-center justify-center rounded-md transition-colors hover:bg-white/10"
          style={{ top: 18, right: 22, color: '#aaa', width: 30, height: 30 }}
          aria-label="Sair do modo foco"
        >
          <CompressIcon />
        </button>

        {error && (
          <div
            className="absolute top-14 left-1/2 -translate-x-1/2 rounded-lg px-4 py-2 text-sm text-center"
            style={{ background: '#2a0a0a', color: '#f87171', whiteSpace: 'nowrap' }}
          >
            {error}
          </div>
        )}

        <Vitrola
          albumArt={albumArt}
          isPlaying={playback?.is_playing ?? false}
          trackName={track?.name}
          scale={1.45}
        />

        <div className="text-center" style={{ minHeight: 64 }}>
          {track ? (
            <>
              <h1 className="text-3xl font-semibold leading-tight" style={{ color: '#fff' }}>
                {track.name}
              </h1>
              <p className="text-base mt-2" style={{ color: '#888' }}>
                {artists}
              </p>
              {playback && (
                <p className="text-sm mt-2" style={{ color: '#444' }}>
                  {formatTime(playback.progress_ms)} / {formatTime(track.duration_ms)}
                </p>
              )}
            </>
          ) : (
            <p style={{ color: '#444' }}>Nenhuma reprodução ativa no Spotify</p>
          )}
        </div>

        <Controls
          isPlaying={playback?.is_playing ?? false}
          volume={volume}
          onToggle={togglePlay}
          onNext={next}
          onPrev={prev}
          onVolume={changeVolume}
        />
      </div>
    )
  }

  // ── Layout normal ────────────────────────────────────────────────────────────
  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#080808' }}>

      {/* ── Left nav ── */}
      <NavPanel
        playlists={playlists}
        currentContextUri={playback?.context?.uri}
        onPlayFromContext={playFromContext}
      />

      {/* ── Main area ── */}
      <div className="flex flex-col flex-1 overflow-hidden">

        {/* Header */}
        <div
          className="shrink-0 flex justify-between items-center px-8 py-4"
          style={{ borderBottom: '1px solid #111' }}
        >
          <span style={{ fontSize: 9, color: '#333', letterSpacing: '0.3em', textTransform: 'uppercase' }}>
            Vinyl Player
          </span>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setFocused(true)}
              className="flex items-center justify-center rounded-md transition-colors hover:bg-white/10"
              style={{ color: '#aaa', width: 30, height: 30 }}
              aria-label="Modo foco"
            >
              <ExpandIcon />
            </button>
            <button
              onClick={() => { logout(); window.location.reload() }}
              className="text-xs rounded-md px-3 py-1.5 transition-colors hover:bg-white/10"
              style={{ color: '#aaa', border: '1px solid #2a2a2a' }}
            >
              Sair
            </button>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div
            className="shrink-0 mx-8 mt-3 rounded-lg px-4 py-2 text-sm text-center"
            style={{ background: '#2a0a0a', color: '#f87171' }}
          >
            {error}
          </div>
        )}

        {/* Center content */}
        <div className="flex-1 flex flex-col items-center justify-center gap-6 overflow-y-auto py-6">

          <Vitrola
            albumArt={albumArt}
            isPlaying={playback?.is_playing ?? false}
            trackName={track?.name}
          />

          {/* Track info */}
          <div className="text-center" style={{ minHeight: 52 }}>
            {track ? (
              <>
                <h1 className="text-xl font-semibold leading-tight" style={{ color: '#fff' }}>
                  {track.name}
                </h1>
                <p className="text-sm mt-1" style={{ color: '#888' }}>
                  {artists}
                </p>
                {playback && (
                  <p className="text-xs mt-1.5" style={{ color: '#444' }}>
                    {formatTime(playback.progress_ms)} / {formatTime(track.duration_ms)}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm" style={{ color: '#444' }}>
                Nenhuma reprodução ativa no Spotify
              </p>
            )}
          </div>

          {/* Controls */}
          <Controls
            isPlaying={playback?.is_playing ?? false}
            volume={volume}
            onToggle={togglePlay}
            onNext={next}
            onPrev={prev}
            onVolume={changeVolume}
          />
        </div>

        {/* Queue row */}
        <QueueRow
          queue={queue}
          currentTrackId={track?.id}
          onTrackSelect={playFromQueue}
        />
      </div>
    </div>
  )
}
