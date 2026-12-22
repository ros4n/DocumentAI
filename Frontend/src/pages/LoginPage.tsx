import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiLogin, saveSession } from '../lib/api'
import { Button } from '../components/ui/button'
import AuthLayout from '../components/auth/AuthLayout'
import Field from '../components/auth/Field'
import { Eye, EyeSlash } from '../components/icons'
import IconButton from '../components/ui/IconButton'

interface LoginPageProps {
  onSignup: () => void
  onLoginSuccess: (name: string) => void
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginPage({ onSignup, onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const emailError = touched.email && !EMAIL_RE.test(email) ? 'Enter a valid email address' : ''
  const passwordError = touched.password && !password ? 'Enter your password' : ''

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password || !EMAIL_RE.test(email)) {
      setTouched({ email: true, password: true })
      setError('')
      return
    }
    setError('')
    setLoading(true)
    try {
      const res = await apiLogin(email.trim(), password)
      saveSession(res.token, res.user)
      onLoginSuccess(res.user.name)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Log in"
      subtitle="Your scans and details are saved to your account."
      footer={
        <>
          New to Snappy?{' '}
          <button type="button" onClick={onSignup} className="-my-3 py-3 font-medium text-accent underline underline-offset-4">
            Create an account
          </button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, email: true }))}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          error={emailError}
        />

        <Field
          label="Password"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, password: true }))}
          autoComplete="current-password"
          error={passwordError}
          trailing={
            <IconButton label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((v) => !v)}>
              {showPassword ? <EyeSlash size={22} /> : <Eye size={22} />}
            </IconButton>
          }
        />

        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        <Button type="submit" className="mt-2 w-full" loading={loading}>
          {loading ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  )
}
