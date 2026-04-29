import type { SpotifyTrack } from '../lib/spotify'

interface QueueRowProps {
  queue: SpotifyTrack[]
  currentTrackId?: string
  onTrackSelect: (track: SpotifyTrack, remaining: SpotifyTrack[]) => void
}

export default function QueueRow({ queue, currentTrackId, onTrackSelect }: QueueRowProps) {
  if (queue.length === 0) return null

  return (
    <div
      className="shrink-0 px-6 py-4"
      style={{ borderTop: '1px solid #161616', background: '#090909' }}
    >
      <p
        className="uppercase mb-3"
        style={{ fontSize: 9, color: '#444', letterSpacing: '0.25em' }}
      >
        A seguir
      </p>

      <div
        className="flex gap-4 overflow-x-auto pb-1"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#222 transparent' }}
      >
        {queue.map((track, idx) => {
          const art = track.album.images[0]?.url
          const isActive = track.id === currentTrackId

          return (
            <button
              key={`${track.id}-${idx}`}
              onClick={() => onTrackSelect(track, queue.slice(idx + 1))}
              title={`${track.name} — ${track.artists.map(a => a.name).join(', ')}`}
              className="shrink-0 flex flex-col items-center gap-1.5"
              style={{ width: 60 }}
            >
              {/* Mini vinyl disc */}
              <div
                className="relative rounded-full overflow-hidden transition-transform duration-200"
                style={{
                  width: 60,
                  height: 60,
                  transform: isActive ? 'scale(1.12)' : 'scale(1)',
                  boxShadow: isActive
                    ? '0 0 0 2px #1DB954, 0 6px 20px rgba(29,185,84,0.25)'
                    : '0 3px 10px rgba(0,0,0,0.5)',
                }}
              >
                {/* Album art */}
                {art
                  ? <img src={art} alt={track.name} className="absolute inset-0 w-full h-full object-cover" />
                  : <div className="absolute inset-0" style={{ background: '#1a1a1a' }} />
                }
                {/* Groove overlay */}
                <div
                  className="absolute inset-0 rounded-full"
                  style={{
                    background:
                      'repeating-radial-gradient(circle at center, transparent 0px, transparent 5px, rgba(0,0,0,0.22) 5px, rgba(0,0,0,0.22) 6px)',
                  }}
                />
                {/* Edge darken */}
                <div
                  className="absolute inset-0 rounded-full"
                  style={{ background: 'radial-gradient(circle, transparent 50%, rgba(0,0,0,0.5) 100%)' }}
                />
                {/* Spindle */}
                <div
                  className="absolute rounded-full"
                  style={{
                    width: 5, height: 5,
                    top: '50%', left: '50%',
                    transform: 'translate(-50%, -50%)',
                    background: 'rgba(0,0,0,0.7)',
                  }}
                />
              </div>

              <span
                className="truncate w-full text-center leading-tight"
                style={{ fontSize: 9, color: isActive ? '#1DB954' : '#555' }}
              >
                {track.name}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
