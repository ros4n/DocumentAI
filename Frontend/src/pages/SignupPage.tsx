import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiRegister, saveSession } from '../lib/api'
import { Button } from '../components/ui/button'
import AuthLayout from '../components/auth/AuthLayout'
import Field from '../components/auth/Field'
import { Eye, EyeSlash } from '../components/icons'
import IconButton from '../components/ui/IconButton'

interface SignupPageProps {
  onLogin: () => void
  onSignupSuccess: (name: string) => void
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function SignupPage({ onLogin, onSignupSuccess }: SignupPageProps) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const touch = (key: string) => setTouched((t) => ({ ...t, [key]: true }))

  const nameError = touched.name && !name.trim() ? 'Enter your full name' : ''
  const emailError = touched.email && !EMAIL_RE.test(email) ? 'Enter a valid email address' : ''
  const passwordError =
    touched.password && password.length < 6 ? 'Use at least 6 characters' : ''

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !EMAIL_RE.test(email) || !password || password.length < 6) {
      setTouched({ name: true, email: true, password: true })
      setError('')
      return
    }
    setError('')
    setLoading(true)
    try {
      const res = await apiRegister(name.trim(), email.trim(), password)
      saveSession(res.token, res.user)
      onSignupSuccess(res.user.name)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Create an account"
      subtitle="Keeps your scans and details on every phone you use."
      footer={
        <>
          Already have an account?{' '}
          <button type="button" onClick={onLogin} className="-my-3 py-3 font-medium text-accent underline underline-offset-4">
            Log in
          </button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <Field
          label="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => touch('name')}
          autoComplete="name"
          error={nameError}
        />

        <Field
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => touch('email')}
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
          onBlur={() => touch('password')}
          autoComplete="new-password"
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
          {loading ? 'Creating account…' : 'Create an account'}
        </Button>
      </form>
    </AuthLayout>
  )
}
