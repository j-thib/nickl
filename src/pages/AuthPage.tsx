import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../contexts/AuthContext'
import AuthShell from '../components/AuthShell'
import { recoveryLinkError } from '../lib/recovery'

type Mode = 'signin' | 'signup' | 'reset'

export default function AuthPage() {
  const { signIn, signUp, sendPasswordReset } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // A dud reset link lands back here; say so instead of showing a bare form.
  const [error, setError] = useState<string | null>(recoveryLinkError)
  const [emailTakenError, setEmailTakenError] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setEmailTakenError(false)
    setMessage(null)
    setSubmitting(true)

    if (mode === 'reset') {
      const { error: resetError } = await sendPasswordReset(email.trim())
      setSubmitting(false)
      if (resetError) {
        setError(resetError.message)
        return
      }
      // Deliberately not confirming whether the address has an account —
      // that would let anyone probe for members.
      setMessage(
        'If that email has an account, a reset link is on its way. The link works once and expires.',
      )
      return
    }

    if (mode === 'signin') {
      const { error: authError } = await signIn(email.trim(), password)
      setSubmitting(false)
      if (authError) {
        setError(authError.message)
      }
      return
    }

    const { error: authError, emailAlreadyInUse } = await signUp(
      email.trim(),
      password,
    )
    setSubmitting(false)

    if (emailAlreadyInUse) {
      setEmailTakenError(true)
      return
    }

    if (authError) {
      setError(authError.message)
      return
    }

    setMessage('Check your email to confirm your account.')
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setEmailTakenError(false)
    setMessage(null)
  }

  const isSignIn = mode === 'signin'
  const isReset = mode === 'reset'

  return (
    <AuthShell>
          {isReset ? (
            <div className="mb-5">
              <p className="text-[17px] font-semibold text-ink mb-1">
                Reset your password
              </p>
              <p className="text-sm text-muted">
                We'll email you a link that lets you set a new one.
              </p>
            </div>
          ) : (
            <div className="flex bg-black/[.05] rounded-full p-1 mb-6">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`flex-1 py-2 text-sm font-semibold rounded-full transition min-h-[40px] ${
                  isSignIn ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`flex-1 py-2 text-sm font-semibold rounded-full transition min-h-[40px] ${
                  !isSignIn ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                Sign up
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="field-label"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
              />
            </div>

            {!isReset && (
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label
                    htmlFor="password"
                    className="field-label !mb-0"
                  >
                    Password
                  </label>
                  {isSignIn && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-semibold text-brand hover:text-brand-dark"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="password"
                  type="password"
                  autoComplete={isSignIn ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field"
                />
              </div>
            )}

            {emailTakenError && (
              <div
                role="alert"
                className="alert-error"
              >
                An account with this email already exists. Try{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="underline font-medium hover:opacity-80"
                >
                  signing in
                </button>{' '}
                instead.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="alert-error"
              >
                {error}
              </div>
            )}

            {message && (
              <div
                role="status"
                className="alert-success"
              >
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary w-full"
            >
              {submitting
                ? 'Please wait…'
                : isReset
                  ? 'Send reset link'
                  : isSignIn
                    ? 'Sign in'
                    : 'Create account'}
            </button>

            {isReset && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full py-2 text-sm font-medium text-muted hover:text-ink transition"
              >
                Back to sign in
              </button>
            )}
          </form>
    </AuthShell>
  )
}
