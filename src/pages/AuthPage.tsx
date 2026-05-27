import { useState, useRef } from 'react'
import { toast } from 'sonner'
import { Eye, EyeOff, Mic, FileText, Brain, Loader2 } from 'lucide-react'
import { useAuthStore } from '../store/authStore'

// ── Floating label input ─────────────────────────────────────────────────────

function FloatingInput({
  id,
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  rightElement,
  disabled,
}: {
  id: string
  label: string
  type?: string
  value: string
  onChange: (v: string) => void
  autoComplete?: string
  rightElement?: React.ReactNode
  disabled?: boolean
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder=" "
        autoComplete={autoComplete}
        disabled={disabled}
        className={`peer w-full rounded-xl border border-white/10 bg-white/[0.04] pb-2 pt-6 text-sm text-foreground transition-colors duration-150 focus:outline-none focus:border-primary disabled:cursor-not-allowed disabled:opacity-50 ${rightElement ? 'px-4 pr-11' : 'px-4'}`}
        style={{ boxShadow: 'none' }}
        onFocus={e => (e.currentTarget.style.boxShadow = '0 0 0 3px rgba(139,92,246,0.15)')}
        onBlur={e => (e.currentTarget.style.boxShadow = 'none')}
      />
      <label
        htmlFor={id}
        className="pointer-events-none absolute left-4 font-normal transition-all duration-150
          top-[0.35rem] text-[10px] font-medium text-muted-foreground
          peer-placeholder-shown:top-[0.95rem] peer-placeholder-shown:text-sm peer-placeholder-shown:font-normal
          peer-focus:top-[0.35rem] peer-focus:text-[10px] peer-focus:font-medium peer-focus:text-primary"
      >
        {label}
      </label>
      {rightElement && (
        <div className="absolute right-3 top-1/2 -translate-y-1/2">
          {rightElement}
        </div>
      )}
    </div>
  )
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  autoComplete?: string
  disabled?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <FloatingInput
      id={id}
      label={label}
      type={show ? 'text' : 'password'}
      value={value}
      onChange={onChange}
      autoComplete={autoComplete}
      disabled={disabled}
      rightElement={
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow(s => !s)}
          className="text-muted-foreground transition-colors hover:text-foreground focus:outline-none"
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      }
    />
  )
}

// ── Feature cards data ───────────────────────────────────────────────────────

const FEATURE_CARDS = [
  {
    Icon: Mic,
    title: 'Live Transcription',
    body: 'Nova-3 AI captures every word with speaker identity',
    delay: '300ms',
    floatDelay: '1200ms',
    floatClass: 'animate-auth-float-1',
  },
  {
    Icon: FileText,
    title: 'Auto MOM Generation',
    body: 'Professional minutes ready before the meeting ends',
    delay: '500ms',
    floatDelay: '1400ms',
    floatClass: 'animate-auth-float-2',
  },
  {
    Icon: Brain,
    title: 'BA Intelligence',
    body: 'Real-time requirement gaps detected as you speak',
    delay: '700ms',
    floatDelay: '1600ms',
    floatClass: 'animate-auth-float-3',
  },
]

// ── Google SVG ───────────────────────────────────────────────────────────────

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

// ── Waveform logo icon ────────────────────────────────────────────────────────

function WaveformIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M2 12h2M6 7v10M10 4v16M14 7v10M18 9v6M22 12h-2" />
    </svg>
  )
}

// ── Success checkmark ─────────────────────────────────────────────────────────

function SuccessView({ onBack }: { onBack: () => void }) {
  return (
    <div className="animate-auth-success flex flex-col items-center gap-5 py-8 text-center">
      <svg viewBox="0 0 52 52" className="h-16 w-16" fill="none">
        <circle
          cx="26" cy="26" r="25"
          stroke="rgb(139,92,246)"
          strokeWidth="1.5"
          style={{
            strokeDasharray: '157',
            strokeDashoffset: '157',
            animation: 'auth-check-circle 0.6s ease-out 0.1s forwards',
          }}
        />
        <path
          d="M14 27l8 8 16-16"
          stroke="rgb(139,92,246)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            strokeDasharray: '40',
            strokeDashoffset: '40',
            animation: 'auth-check-mark 0.4s ease-out 0.7s forwards',
          }}
        />
      </svg>
      <div>
        <p className="text-lg font-semibold text-foreground">Account created!</p>
        <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
          Check your email to confirm your account<br />before signing in.
        </p>
      </div>
      <button
        type="button"
        onClick={onBack}
        className="text-sm text-primary underline-offset-2 hover:underline transition-all"
      >
        Back to Sign In
      </button>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AuthPage() {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shaking, setShaking] = useState(false)
  const [signUpSuccess, setSignUpSuccess] = useState(false)

  // Sign In fields
  const [siEmail, setSiEmail] = useState('')
  const [siPassword, setSiPassword] = useState('')

  // Sign Up fields
  const [suName, setSuName] = useState('')
  const [suEmail, setSuEmail] = useState('')
  const [suPassword, setSuPassword] = useState('')
  const [suConfirm, setSuConfirm] = useState('')
  const [suOrg, setSuOrg] = useState('')

  const [forgotLoading, setForgotLoading] = useState(false)

  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const { signIn, signUp, signInWithGoogle, forgotPassword } = useAuthStore()

  const handleForgotPassword = async () => {
    const email = siEmail.trim()
    if (!email) {
      toast.error('Enter your email address first, then click Forgot password.')
      return
    }
    setForgotLoading(true)
    const { error: fpErr } = await forgotPassword(email)
    setForgotLoading(false)
    if (fpErr) {
      toast.error(fpErr)
    } else {
      toast.success('Password reset email sent. Check your inbox.')
    }
  }

  const triggerShake = () => {
    setShaking(true)
    clearTimeout(shakeTimerRef.current)
    shakeTimerRef.current = setTimeout(() => setShaking(false), 450)
  }

  const switchTab = (t: 'signin' | 'signup') => {
    setTab(t)
    setError(null)
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    const emailTrimmed = siEmail.trim()
    if (!emailTrimmed || !siPassword) {
      setError('Please fill in all fields.')
      triggerShake()
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setError('Enter a valid email address.')
      triggerShake()
      return
    }
    setIsLoading(true)
    setError(null)
    const { error: authError } = await signIn(emailTrimmed, siPassword)
    setIsLoading(false)
    if (authError) {
      setError(authError)
      triggerShake()
    }
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    const nameTrimmed = suName.trim()
    const emailTrimmed = suEmail.trim()
    if (!nameTrimmed || !emailTrimmed || !suPassword || !suConfirm) {
      setError('Please fill in all required fields.')
      triggerShake()
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setError('Enter a valid email address.')
      triggerShake()
      return
    }
    if (suPassword.length < 6) {
      setError('Password must be at least 6 characters.')
      triggerShake()
      return
    }
    if (suPassword !== suConfirm) {
      setError('Passwords do not match.')
      triggerShake()
      return
    }
    setIsLoading(true)
    setError(null)
    const { error: authError } = await signUp(emailTrimmed, suPassword, nameTrimmed, suOrg.trim() || undefined)
    setIsLoading(false)
    if (authError) {
      setError(authError)
      triggerShake()
    } else {
      setSignUpSuccess(true)
    }
  }

  const handleGoogle = async () => {
    const { error: authError } = await signInWithGoogle()
    if (authError) {
      const msg = authError.toLowerCase().includes('configured') || authError.toLowerCase().includes('provider')
        ? 'Google auth not configured in Supabase yet.'
        : authError
      toast.error(msg)
    }
  }

  const isDisabled = isLoading

  return (
    <div className="dark animate-auth-page-in flex h-screen w-screen overflow-hidden" style={{ background: '#07111f' }}>

      {/* ── Left brand panel (hidden below 700px) ── */}
      <div
        className="auth-brand-panel relative hidden min-[700px]:flex w-[40%] shrink-0 flex-col justify-between overflow-hidden p-10"
      >
        {/* Animated background gradient */}
        <div className="pointer-events-none absolute inset-0 auth-brand-bg" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(139,92,246,0.18),transparent_50%),radial-gradient(circle_at_80%_80%,rgba(45,212,191,0.1),transparent_40%)]" />

        {/* Logo + tagline */}
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(139,92,246,0.95),rgba(45,212,191,0.82))] text-white shadow-[0_12px_24px_-12px_rgba(139,92,246,0.6)]">
              <WaveformIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-semibold tracking-tight text-white">Meeting 360</div>
              <div className="text-[11px] text-white/50">by Fristine Tech</div>
            </div>
          </div>
          <p className="mt-4 text-[15px] font-medium leading-snug text-white/70">
            Every meeting.<br />
            <span className="text-white/90">Perfectly captured.</span>
          </p>
        </div>

        {/* Feature cards */}
        <div className="relative z-10 flex flex-col gap-3 py-4">
          {FEATURE_CARDS.map((card, i) => {
            const { Icon, title, body, delay, floatClass } = card
            return (
              <div
                key={i}
                className={`auth-feature-card ${floatClass}`}
                style={{ animationDelay: `${delay}` } as React.CSSProperties}
              >
                <div className="relative overflow-hidden rounded-2xl border border-white/8 p-4"
                  style={{ background: 'rgba(255,255,255,0.04)', backdropFilter: 'blur(12px)' }}>
                  {/* Left purple glow edge */}
                  <div
                    className="absolute left-0 top-3 bottom-3 w-[3px] rounded-full"
                    style={{ background: 'linear-gradient(180deg, rgba(139,92,246,0.8), rgba(45,212,191,0.6))', boxShadow: '0 0 10px 2px rgba(139,92,246,0.35)' }}
                  />
                  <div className="ml-3 flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/8 bg-white/5">
                      <Icon className="h-4 w-4 text-purple-400" />
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold text-white/90">{title}</div>
                      <div className="mt-0.5 text-[12px] leading-snug text-white/45">{body}</div>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Bottom trust row */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex -space-x-2">
            {[['P', '#8b5cf6'], ['R', '#2dd4bf'], ['S', '#f59e0b']].map(([initial, color], i) => (
              <div
                key={i}
                className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#07111f] text-[10px] font-semibold text-white"
                style={{ background: color as string }}
                aria-hidden="true"
              >
                {initial}
              </div>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-white/40">
            Trusted for requirement gathering, client reviews,<br />and sprint retrospectives
          </p>
        </div>
      </div>

      {/* ── Right form panel ── */}
      <div className="relative flex flex-1 flex-col overflow-auto">
        {/* Compact brand bar (small screens only) */}
        <div className="flex min-[700px]:hidden items-center gap-3 border-b border-white/8 px-6 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[linear-gradient(135deg,rgba(139,92,246,0.95),rgba(45,212,191,0.82))] text-white">
            <WaveformIcon className="h-4 w-4" />
          </div>
          <span className="text-base font-semibold tracking-tight text-foreground">Meeting 360</span>
        </div>

        <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md">

            {/* Header */}
            <div className="mb-7">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {tab === 'signin' ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {tab === 'signin' ? 'Sign in to your Meeting 360 workspace.' : 'Start capturing meetings intelligently.'}
              </p>
            </div>

            {/* Tab switcher */}
            <div className="mb-6 flex gap-1 rounded-xl border border-white/8 bg-white/[0.03] p-1">
              {(['signin', 'signup'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => switchTab(t)}
                  className={`flex-1 rounded-lg py-2 text-sm font-medium transition-all duration-200 ${
                    tab === t
                      ? 'bg-primary text-white shadow-[0_4px_12px_-4px_rgba(139,92,246,0.6)]'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t === 'signin' ? 'Sign In' : 'Sign Up'}
                </button>
              ))}
            </div>

            {/* Success state overlay for sign up */}
            {signUpSuccess ? (
              <SuccessView onBack={() => { setSignUpSuccess(false); switchTab('signin') }} />
            ) : (
              <>
                {/* Sliding form container */}
                <div className={`overflow-hidden ${shaking ? 'animate-auth-form-shake' : ''}`}>
                  <div
                    className="flex transition-transform duration-350 ease-[cubic-bezier(0.4,0,0.2,1)]"
                    style={{
                      width: '200%',
                      transform: tab === 'signin' ? 'translateX(0%)' : 'translateX(-50%)',
                    }}
                  >
                    {/* ── Sign In form ── */}
                    <form
                      onSubmit={handleSignIn}
                      style={{ width: '50%', paddingRight: '1px' }}
                      noValidate
                    >
                      <div className="flex flex-col gap-3.5">
                        <FloatingInput
                          id="si-email"
                          label="Email"
                          type="email"
                          value={siEmail}
                          onChange={setSiEmail}
                          autoComplete="email"
                          disabled={isDisabled}
                        />
                        <div>
                          <PasswordInput
                            id="si-password"
                            label="Password"
                            value={siPassword}
                            onChange={setSiPassword}
                            autoComplete="current-password"
                            disabled={isDisabled}
                          />
                          <div className="mt-1.5 flex justify-end">
                            <button
                              type="button"
                              className="text-[11px] text-muted-foreground underline-offset-2 transition-colors hover:text-primary hover:underline"
                              onClick={handleForgotPassword}
                              disabled={forgotLoading}
                            >
                              {forgotLoading ? 'Sending…' : 'Forgot password?'}
                            </button>
                          </div>
                        </div>

                        {/* Error */}
                        {error && tab === 'signin' && (
                          <p className="animate-auth-error-in rounded-lg border border-destructive/20 bg-destructive/8 px-3 py-2 text-xs text-destructive">
                            {error}
                          </p>
                        )}

                        <AuthSubmitButton isLoading={isLoading} label="Sign In" loadingLabel="Signing in..." />
                      </div>
                    </form>

                    {/* ── Sign Up form ── */}
                    <form
                      onSubmit={handleSignUp}
                      style={{ width: '50%', paddingLeft: '1px' }}
                      noValidate
                    >
                      <div className="flex flex-col gap-3">
                        <FloatingInput
                          id="su-name"
                          label="Full name"
                          value={suName}
                          onChange={setSuName}
                          autoComplete="name"
                          disabled={isDisabled}
                        />
                        <FloatingInput
                          id="su-email"
                          label="Email"
                          type="email"
                          value={suEmail}
                          onChange={setSuEmail}
                          autoComplete="email"
                          disabled={isDisabled}
                        />
                        <PasswordInput
                          id="su-password"
                          label="Password"
                          value={suPassword}
                          onChange={setSuPassword}
                          autoComplete="new-password"
                          disabled={isDisabled}
                        />
                        <PasswordInput
                          id="su-confirm"
                          label="Confirm password"
                          value={suConfirm}
                          onChange={setSuConfirm}
                          autoComplete="new-password"
                          disabled={isDisabled}
                        />
                        <FloatingInput
                          id="su-org"
                          label="Organization (optional)"
                          value={suOrg}
                          onChange={setSuOrg}
                          autoComplete="organization"
                          disabled={isDisabled}
                        />

                        {/* Error */}
                        {error && tab === 'signup' && (
                          <p className="animate-auth-error-in rounded-lg border border-destructive/20 bg-destructive/8 px-3 py-2 text-xs text-destructive">
                            {error}
                          </p>
                        )}

                        <AuthSubmitButton isLoading={isLoading} label="Create Account" loadingLabel="Creating account..." />
                      </div>
                    </form>
                  </div>
                </div>

                {/* Divider + Google */}
                <div className="mt-5">
                  <div className="relative flex items-center gap-3">
                    <div className="h-px flex-1 bg-white/8" />
                    <span className="text-[11px] text-muted-foreground">or</span>
                    <div className="h-px flex-1 bg-white/8" />
                  </div>
                  <button
                    type="button"
                    onClick={handleGoogle}
                    className="mt-3 flex w-full items-center justify-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-sm text-foreground transition-all duration-200 hover:border-white/18 hover:bg-white/[0.06] active:scale-[0.98]"
                  >
                    <GoogleLogo />
                    Continue with Google
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 text-center text-[11px] text-muted-foreground/50">
          Meeting 360 · Fristine Tech · Meeting intelligence platform
        </div>
      </div>
    </div>
  )
}

// ── Submit button with shimmer ────────────────────────────────────────────────

function AuthSubmitButton({ isLoading, label, loadingLabel }: { isLoading: boolean; label: string; loadingLabel: string }) {
  return (
    <button
      type="submit"
      disabled={isLoading}
      className="auth-submit-btn relative mt-1 w-full overflow-hidden rounded-xl py-3 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
      style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 50%, #5b21b6 100%)' }}
    >
      <span className="auth-shimmer-overlay" />
      <span className="relative z-10 flex items-center justify-center gap-2">
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {loadingLabel}
          </>
        ) : (
          label
        )}
      </span>
    </button>
  )
}
