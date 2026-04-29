import { useRef } from 'react'
import type { SpotifyTrack, SpotifyPlaylist } from '../lib/spotify'

interface PlaylistRowProps {
  tracks: SpotifyTrack[]
  playlists: SpotifyPlaylist[]
  activePlaylist: SpotifyPlaylist | null
  currentTrackId?: string
  onTrackSelect: (track: SpotifyTrack) => void
  onPlaylistSelect: (playlist: SpotifyPlaylist) => void
}

function getAlbumArt(track: SpotifyTrack): string | undefined {
  return track.album.images[0]?.url
}

export default function PlaylistRow({
  tracks,
  playlists,
  activePlaylist,
  currentTrackId,
  onTrackSelect,
  onPlaylistSelect,
}: PlaylistRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)

  return (
    <div className="w-full max-w-2xl">
      {/* Playlist selector */}
      <div className="flex items-center gap-3 mb-4">
        <span className="text-gray-500 text-sm uppercase tracking-widest" style={{ fontSize: 10 }}>
          Playlist
        </span>
        <select
          value={activePlaylist?.id ?? ''}
          onChange={e => {
            const pl = playlists.find(p => p.id === e.target.value)
            if (pl) onPlaylistSelect(pl)
          }}
          className="flex-1 text-sm rounded-lg px-3 py-1.5 outline-none border border-transparent focus:border-green-600 transition-colors cursor-pointer"
          style={{ background: '#1a1a1a', color: '#ccc' }}
        >
          <option value="">Selecione uma playlist…</option>
          {playlists.map(pl => (
            <option key={pl.id} value={pl.id}>
              {pl.name}
            </option>
          ))}
        </select>
      </div>

      {/* Vinyl disc row */}
      {tracks.length > 0 ? (
        <div
          ref={rowRef}
          className="playlist-scroll flex gap-4 overflow-x-auto pb-3"
          style={{ scrollbarWidth: 'thin', scrollbarColor: '#333 transparent' }}
        >
          {tracks.map(track => {
            const art = getAlbumArt(track)
            const isActive = track.id === currentTrackId

            return (
              <button
                key={track.id}
                onClick={() => onTrackSelect(track)}
                title={`${track.name} — ${track.artists.map(a => a.name).join(', ')}`}
                className="flex-shrink-0 flex flex-col items-center gap-2 group"
                style={{ width: 72 }}
              >
                {/* Vinyl disc */}
                <div
                  className="relative rounded-full flex items-center justify-center transition-transform duration-200"
                  style={{
                    width: 72,
                    height: 72,
                    background:
                      'repeating-radial-gradient(circle at center, #0e0e0e 0px, #0e0e0e 1px, #1a1a1a 1px, #1a1a1a 4px, #111 4px, #111 5px)',
                    transform: isActive ? 'scale(1.15)' : 'scale(1)',
                    boxShadow: isActive
                      ? '0 0 0 2px #1DB954, 0 8px 24px rgba(29,185,84,0.3)'
                      : '0 4px 12px rgba(0,0,0,0.5)',
                  }}
                >
                  {/* Center label */}
                  <div
                    className="rounded-full overflow-hidden"
                    style={{ width: 28, height: 28 }}
                  >
                    {art ? (
                      <img src={art} alt={track.name} className="w-full h-full object-cover" />
                    ) : (
                      <div
                        className="w-full h-full"
                        style={{ background: '#2a2a2a' }}
                      />
                    )}
                  </div>
                </div>

                {/* Track name */}
                <span
                  className="text-center leading-tight overflow-hidden"
                  style={{
                    fontSize: 10,
                    color: isActive ? '#1DB954' : '#666',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    width: 72,
                  }}
                >
                  {track.name}
                </span>
              </button>
            )
          })}
        </div>
      ) : activePlaylist ? (
        <div className="text-center text-gray-600 py-6 text-sm">Carregando faixas…</div>
      ) : (
        <div className="text-center text-gray-700 py-6 text-sm">
          Selecione uma playlist para ver as faixas
        </div>
      )}
    </div>
  )
}
