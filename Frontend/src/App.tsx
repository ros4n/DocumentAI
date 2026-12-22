import { Suspense, lazy, useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { Toaster, toast } from 'sonner'
import { apiMe, clearSession, getSession, isAuthError } from './lib/api'
import { claimProfile, prefillProfileName } from './lib/profile'
import { THEME_EVENT, resolvedTheme } from './lib/theme'
import { useBackHandler } from './hooks/useBackHandler'
import { IconProvider } from './components/icons'

// Route-level code splitting: a logged-out visitor only downloads the
// landing chunk; the app shell (HomePage + capture/OCR/fill pipeline,
// framer, all dialogs) loads on demand after sign-in.
const LandingPage = lazy(() => import('./pages/LandingPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const SignupPage = lazy(() => import('./pages/SignupPage'))
const HomePage = lazy(() => import('./pages/HomePage'))

type Page = 'landing' | 'login' | 'signup' | 'home'

function Splash() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-surface-page">
      <img src="/icon.svg" alt="Snappy" className="size-16" />
    </div>
  )
}

export default function App() {
  // A stored session opens the app straight away; the token is verified in the
  // background, so a slow or unreachable server never blocks or signs you out.
  const [page, setPage] = useState<Page>(() => {
    if (getSession()) return 'home'
    // Installed on the home screen: skip the marketing page.
    return window.matchMedia('(display-mode: standalone)').matches ? 'login' : 'landing'
  })
  const [direction, setDirection] = useState(1)
  const [theme, setTheme] = useState(resolvedTheme)

  useEffect(() => {
    const onTheme = () => setTheme(resolvedTheme())
    window.addEventListener(THEME_EVENT, onTheme)
    return () => window.removeEventListener(THEME_EVENT, onTheme)
  }, [])

  useEffect(() => {
    const session = getSession()
    if (!session) return
    claimProfile(session.user.id)
    apiMe(session.token)
      .then((user) => prefillProfileName(user.name))
      .catch((err) => {
        if (!isAuthError(err)) return
        clearSession()
        setPage('login')
        toast('Your session ended. Log in again.')
      })
  }, [])

  useBackHandler(page === 'login' || page === 'signup', () => go('landing', -1))

  const goHome = (name: string, isFreshSignup: boolean) => {
    const session = getSession()
    if (session) claimProfile(session.user.id)
    prefillProfileName(name, isFreshSignup)
    setDirection(1)
    setPage('home')
  }

  const logout = () => {
    clearSession()
    setDirection(-1)
    setPage('login')
  }

  const go = (next: Page, dir: number) => {
    setDirection(dir)
    setPage(next)
  }

  const routed = (
    <div
      key={page}
      className="page-enter flex w-full justify-center"
      style={{ '--page-enter-x': `${direction >= 0 ? 24 : -24}px` } as CSSProperties}
    >
      {page === 'landing' && (
        <LandingPage onGetStarted={() => go('signup', 1)} onLogin={() => go('login', 1)} />
      )}
      {page === 'signup' && (
        <div className="app-shell">
          <SignupPage onLogin={() => go('login', -1)} onSignupSuccess={(name) => goHome(name, true)} />
        </div>
      )}
      {page === 'login' && (
        <div className="app-shell">
          <LoginPage onSignup={() => go('signup', 1)} onLoginSuccess={(name) => goHome(name, false)} />
        </div>
      )}
      {page === 'home' && (
        <div className="app-shell">
          <HomePage onLogout={logout} />
        </div>
      )}
    </div>
  )

  return (
    <IconProvider>
      <Suspense fallback={<Splash />}>{routed}</Suspense>
      <Toaster
        theme={theme}
        position="bottom-center"
        offset={104}
        mobileOffset={{ bottom: 'calc(var(--toast-bottom, 24px) + env(safe-area-inset-bottom))', left: 16, right: 16 }}
        toastOptions={{
          duration: 4000,
          style: {
            background: 'var(--text)',
            color: 'var(--bg)',
            border: 'none',
            borderRadius: 12,
            fontFamily: 'var(--sans)',
            fontSize: 15,
          },
          actionButtonStyle: {
            background: 'transparent',
            color: 'inherit',
            fontSize: 15,
            fontWeight: 600,
            height: 40,
            textDecoration: 'underline',
            textUnderlineOffset: 3,
          },
        }}
      />
    </IconProvider>
  )
}
