import type { SpotifyPlaylist } from '../lib/spotify'

interface NavPanelProps {
  playlists: SpotifyPlaylist[]
  currentContextUri?: string | null
  onPlayFromContext: (contextUri: string, position: number) => void
}

export default function NavPanel({ playlists, currentContextUri, onPlayFromContext }: NavPanelProps) {
  const playRandom = (playlist: SpotifyPlaylist) => {
    const total = playlist.tracks?.total ?? 1
    const position = Math.floor(Math.random() * total)
    onPlayFromContext(playlist.uri, position)
  }

  return (
    <aside
      className="flex flex-col shrink-0 overflow-hidden"
      style={{ width: 264, background: '#0d0d0d', borderRight: '1px solid #1a1a1a' }}
    >
      <div className="px-5 pt-6 pb-3 shrink-0">
        <span style={{ fontSize: 9, color: '#444', letterSpacing: '0.25em', textTransform: 'uppercase' }}>
          Playlists
        </span>
      </div>

      <div
        className="flex-1 overflow-y-auto"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#222 transparent' }}
      >
        {playlists.map(playlist => {
          const cover = playlist.images[0]?.url
          const isActive = playlist.uri === currentContextUri

          return (
            <button
              key={playlist.id}
              onClick={() => playRandom(playlist)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/5 active:bg-white/10"
              style={{ background: isActive ? 'rgba(29,185,84,0.07)' : 'transparent' }}
            >
              <div
                className="rounded shrink-0 overflow-hidden flex items-center justify-center"
                style={{
                  width: 40,
                  height: 40,
                  background: '#1a1a1a',
                  boxShadow: isActive ? '0 0 0 2px #1DB954' : 'none',
                }}
              >
                {cover
                  ? <img src={cover} className="w-full h-full object-cover" alt={playlist.name} />
                  : <svg width="16" height="16" viewBox="0 0 24 24" fill="#333"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z" /></svg>
                }
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-sm truncate" style={{ color: isActive ? '#1DB954' : '#ccc' }}>
                  {playlist.name}
                </p>
                <p className="text-xs" style={{ color: isActive ? '#17a24a' : '#555' }}>
                  {playlist.tracks?.total ?? '—'} faixas
                </p>
              </div>

              <svg width="14" height="14" viewBox="0 0 24 24" fill={isActive ? '#1DB954' : '#333'}>
                <path d="M8 5v14l11-7z" />
              </svg>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
