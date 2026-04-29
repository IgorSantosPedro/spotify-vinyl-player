import { useState, useEffect, useRef } from 'react'

interface VitrolaProps {
  albumArt?: string
  isPlaying: boolean
  trackName?: string
  scale?: number
}

export default function Vitrola({ albumArt, isPlaying, trackName, scale = 1 }: VitrolaProps) {
  const s = scale
  const [displayedArt, setDisplayedArt] = useState(albumArt)
  const [swapState, setSwapState] = useState<'idle' | 'exit' | 'enter'>('idle')
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (albumArt === displayedArt) return

    if (timeoutRef.current) clearTimeout(timeoutRef.current)

    setSwapState('exit')
    timeoutRef.current = setTimeout(() => {
      setDisplayedArt(albumArt)
      setSwapState('enter')
      timeoutRef.current = setTimeout(() => setSwapState('idle'), 280)
    }, 260)

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [albumArt])

  const innerStyle: React.CSSProperties =
    swapState === 'exit'
      ? { animation: 'disc-exit 260ms ease forwards' }
      : swapState === 'enter'
        ? { animation: 'disc-enter 280ms ease forwards' }
        : {}

  const r = (n: number) => Math.round(n * s)

  return (
    <div className="flex items-center justify-center select-none">
      {/* Plinth (base) */}
      <div
        className="relative flex items-center justify-center rounded-3xl shadow-2xl"
        style={{
          width: r(420),
          height: r(390),
          background: 'linear-gradient(145deg, #1c1c1c 0%, #111 60%, #0d0d0d 100%)',
          boxShadow: '0 40px 100px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,255,255,0.05)',
        }}
      >
        {/* Platter recess */}
        <div
          className="absolute rounded-full"
          style={{
            width: r(320),
            height: r(320),
            background: 'radial-gradient(circle, #0a0a0a 0%, #111 100%)',
            boxShadow: 'inset 0 4px 20px rgba(0,0,0,0.9)',
            left: r(28),
            top: r(35),
          }}
        />

        {/* Vinyl record — this div rotates */}
        <div
          className="vinyl-record absolute rounded-full"
          style={{
            width: r(294),
            height: r(294),
            left: r(41),
            top: r(48),
            borderRadius: '50%',
            overflow: 'hidden',
            boxShadow: '0 4px 24px rgba(0,0,0,0.6)',
            animationPlayState: isPlaying ? 'running' : 'paused',
          }}
        >
          {/* Inner layers — animated on track change */}
          <div className="absolute inset-0" style={{ perspective: 600 }}>
            <div className="absolute inset-0" style={{ ...innerStyle, transformStyle: 'preserve-3d' }}>
              {displayedArt ? (
                <img
                  src={displayedArt}
                  alt={trackName}
                  className="absolute inset-0 w-full h-full object-cover rounded-full"
                />
              ) : (
                <div className="absolute inset-0 rounded-full" style={{ background: '#111' }} />
              )}

              {/* Vinyl groove overlay */}
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  background:
                    'repeating-radial-gradient(circle at center, transparent 0px, transparent 6px, rgba(0,0,0,0.28) 6px, rgba(0,0,0,0.28) 7px)',
                }}
              />

              {/* Edge darkening */}
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  background: 'radial-gradient(circle, transparent 55%, rgba(0,0,0,0.55) 100%)',
                }}
              />

              {/* Spindle hole */}
              <div
                className="absolute rounded-full"
                style={{
                  width: r(8),
                  height: r(8),
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  background: '#080808',
                  boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.1)',
                  zIndex: 10,
                }}
              />
            </div>
          </div>
        </div>

        {/* Tonearm pivot */}
        <div
          className="absolute rounded-full"
          style={{
            width: r(14),
            height: r(14),
            top: r(28),
            right: r(28),
            background: 'radial-gradient(circle, #888 0%, #444 100%)',
            boxShadow: '0 2px 6px rgba(0,0,0,0.6)',
            zIndex: 20,
          }}
        />

        {/* Tonearm */}
        <div
          className="absolute"
          style={{
            width: r(3),
            height: r(138),
            top: r(35),
            right: r(33),
            background: 'linear-gradient(180deg, #888 0%, #555 70%, #333 100%)',
            borderRadius: 2,
            transformOrigin: '50% 0%',
            transform: isPlaying ? 'rotate(28deg)' : 'rotate(-8deg)',
            transition: 'transform 1.2s cubic-bezier(0.4, 0, 0.2, 1)',
            zIndex: 15,
          }}
        >
          <div
            style={{
              position: 'absolute',
              bottom: -4,
              left: '50%',
              transform: 'translateX(-50%)',
              width: r(6),
              height: r(6),
              background: '#aaa',
              borderRadius: '50%',
            }}
          />
        </div>

        {/* Brand label */}
        <div
          className="absolute tracking-widest uppercase"
          style={{
            bottom: r(16),
            left: 0,
            right: 0,
            textAlign: 'center',
            color: '#333',
            fontSize: r(9),
            letterSpacing: '0.3em',
          }}
        >
          Vinyl Player
        </div>
      </div>
    </div>
  )
}
