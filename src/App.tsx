import { useEffect, useState, Component, type ReactNode } from 'react'
import { isLoggedIn, exchangeCode, redirectToAuth } from './lib/spotify'
import MainPlayer from './components/MainPlayer'

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ background: '#080808', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ background: '#1a0a0a', border: '1px solid #5a1a1a', borderRadius: 12, padding: 24, maxWidth: 600, width: '100%' }}>
            <p style={{ color: '#f87171', fontWeight: 600, marginBottom: 8 }}>Erro de renderização</p>
            <pre style={{ color: '#fca5a5', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              {this.state.error.message}
              {'\n\n'}
              {this.state.error.stack}
            </pre>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined

function SetupScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center px-6" style={{ background: '#080808' }}>
      <div className="max-w-md w-full text-center">
        <div className="text-5xl mb-6">🎵</div>
        <h1 className="text-2xl font-semibold mb-2">Configuração necessária</h1>
        <p className="text-sm mb-6" style={{ color: '#888' }}>
          Crie um arquivo <code className="px-1 py-0.5 rounded text-xs" style={{ background: '#1a1a1a', color: '#1DB954' }}>.env</code> na raiz do projeto com seu Spotify Client ID.
        </p>
        <pre
          className="text-left text-xs rounded-xl p-4 mb-6"
          style={{ background: '#111', color: '#aaa', border: '1px solid #222' }}
        >
{`# .env
VITE_SPOTIFY_CLIENT_ID=seu_client_id_aqui`}
        </pre>
        <p className="text-xs" style={{ color: '#555' }}>
          Crie seu app em{' '}
          <span style={{ color: '#1DB954' }}>developer.spotify.com</span>
          {' '}e adicione{' '}
          <code className="px-1 rounded" style={{ background: '#1a1a1a' }}>http://localhost:5173</code>
          {' '}como Redirect URI.
        </p>
      </div>
    </div>
  )
}

function LoginScreen({ onLogin }: { onLogin: () => void }) {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-8 px-6"
      style={{ background: '#080808' }}
    >
      {/* Decorative record */}
      <div
        className="rounded-full flex items-center justify-center"
        style={{
          width: 120,
          height: 120,
          background:
            'repeating-radial-gradient(circle at center, #0e0e0e 0px, #0e0e0e 1px, #1a1a1a 1px, #1a1a1a 5px)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.8)',
        }}
      >
        <div
          className="rounded-full"
          style={{ width: 40, height: 40, background: '#1DB954', opacity: 0.9 }}
        />
      </div>

      <div className="text-center">
        <h1 className="text-3xl font-semibold mb-2">Vinyl Player</h1>
        <p className="text-sm" style={{ color: '#666' }}>
          Sua vitrola de vinil virtual
        </p>
      </div>

      <button
        onClick={onLogin}
        className="flex items-center gap-3 px-8 py-3 rounded-full font-semibold text-sm text-black transition-transform hover:scale-105 active:scale-95"
        style={{ background: '#1DB954' }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
        </svg>
        Entrar com Spotify
      </button>
    </div>
  )
}

export default function App() {
  const [authed, setAuthed] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')

    if (code) {
      window.history.replaceState({}, '', '/')
      exchangeCode(code)
        .then(() => setAuthed(true))
        .catch(console.error)
        .finally(() => setLoading(false))
    } else {
      setAuthed(isLoggedIn())
      setLoading(false)
    }
  }, [])

  if (!CLIENT_ID) return <SetupScreen />

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen" style={{ background: '#080808' }}>
        <div
          className="w-8 h-8 rounded-full border-2 border-transparent animate-spin"
          style={{ borderTopColor: '#1DB954' }}
        />
      </div>
    )
  }

  if (!authed) return <LoginScreen onLogin={redirectToAuth} />

  return (
    <ErrorBoundary>
      <MainPlayer />
    </ErrorBoundary>
  )
}
