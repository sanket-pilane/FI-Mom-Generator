import { useState, useRef } from 'react'
import { toast } from 'sonner'
import { Eye, EyeOff, Mic, Loader2, Sun, Moon } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuthStore } from '../store/authStore'

// ── Floating label input (SaaS lightweight style) ─────────────────────────

function FloatingInput({
  id,
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  rightElement,
  disabled,
  theme,
}: {
  id: string
  label: string
  type?: string
  value: string
  onChange: (v: string) => void
  autoComplete?: string
  rightElement?: React.ReactNode
  disabled?: boolean
  theme: 'light' | 'dark'
}) {
  return (
    <div className="relative w-full">
      <input
        id={id}
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder=" "
        autoComplete={autoComplete}
        disabled={disabled}
        className={`peer w-full rounded-xl border text-sm transition-all duration-300 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 pb-2.5 pt-6 px-4 ${
          theme === 'light'
            ? 'bg-slate-50/50 border-slate-200/80 text-slate-900 focus:bg-white focus:border-[#6366F1] focus:ring-4 focus:ring-indigo-500/5'
            : 'bg-slate-900/30 border-white/5 text-white focus:bg-slate-900/50 focus:border-[#8B5CF6] focus:ring-4 focus:ring-purple-500/10'
        }`}
      />
      <label
        htmlFor={id}
        className={`pointer-events-none absolute left-4 font-normal transition-all duration-300 origin-left
          top-[1.05rem] text-sm
          peer-placeholder-shown:top-[1.05rem] peer-placeholder-shown:text-sm
          peer-focus:top-[0.45rem] peer-focus:text-[10px] peer-focus:font-semibold
          peer-[:not(:placeholder-shown)]:top-[0.45rem] peer-[:not(:placeholder-shown)]:text-[10px] peer-[:not(:placeholder-shown)]:font-semibold ${
            theme === 'light'
              ? 'text-slate-400 peer-focus:text-[#6366F1] peer-[:not(:placeholder-shown)]:text-slate-500'
              : 'text-white/30 peer-focus:text-[#8B5CF6] peer-[:not(:placeholder-shown)]:text-white/40'
          }`}
      >
        {label}
      </label>
      
      {rightElement && (
        <div className="absolute right-3.5 bottom-2.5 transition-colors">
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
  theme,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  autoComplete?: string
  disabled?: boolean
  theme: 'light' | 'dark'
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
      theme={theme}
      rightElement={
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow(s => !s)}
          className={`transition-colors focus:outline-none ${
            theme === 'light' ? 'text-slate-400 hover:text-slate-600' : 'text-white/30 hover:text-white/60'
          }`}
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      }
    />
  )
}

// ── Google SVG ───────────────────────────────────────────────────────────────

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" className="shrink-0">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

// ── Success checkmark ─────────────────────────────────────────────────────────

function SuccessView({ onBack, theme }: { onBack: () => void; theme: 'light' | 'dark' }) {
  return (
    <div className="flex flex-col items-center gap-5 py-6 text-center">
      <svg viewBox="0 0 52 52" className="h-14 w-14" fill="none">
        <circle
          cx="26" cy="26" r="25"
          stroke={theme === 'light' ? '#6366F1' : '#8B5CF6'}
          strokeWidth="1.5"
          style={{
            strokeDasharray: '157',
            strokeDashoffset: '157',
            animation: 'auth-check-circle 0.6s ease-out 0.1s forwards',
          }}
        />
        <path
          d="M14 27l8 8 16-16"
          stroke={theme === 'light' ? '#00D4AA' : '#00D4AA'}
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
        <p className={`text-base font-bold font-sans-humanist ${theme === 'light' ? 'text-slate-900' : 'text-white'}`}>Account created!</p>
        <p className={`mt-1.5 text-xs leading-relaxed font-sans-humanist ${theme === 'light' ? 'text-slate-550' : 'text-white/40'}`}>
          Check your email to confirm your account<br />before signing in.
        </p>
      </div>
      <button
        type="button"
        onClick={onBack}
        className={`mt-2 text-xs font-bold tracking-wider uppercase underline underline-offset-4 transition-colors ${
          theme === 'light' ? 'text-[#6366F1] hover:text-[#6366F1]/80' : 'text-[#8B5CF6] hover:text-[#8B5CF6]/80'
        }`}
      >
        Back to Sign In
      </button>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AuthPage() {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [isLoading, setIsLoading] = useState(false)

  const leftCards = [
    {
      title: 'Live Transcription',
      desc: 'Nova-3 AI captures every word with speaker identity in real time',
      top: '18%',
      left: '5%',
      animClass: 'float-l1-anim',
      accentColor: '#00D4AA',
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
          <path d="M12 2v20M17 5v14M7 9v6M22 8v8M2 10v4" strokeLinecap="round" />
        </svg>
      )
    },
    {
      title: 'Auto MOM Generation',
      desc: 'Professional minutes ready before the meeting even ends',
      top: '42%',
      left: '7%',
      animClass: 'float-l2-anim',
      accentColor: '#00D4AA',
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
          <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" strokeLinecap="round" />
        </svg>
      )
    },
    {
      title: 'Smart Search',
      desc: 'Search across all your past meetings instantly by keyword or speaker',
      top: '66%',
      left: '4%',
      animClass: 'float-l3-anim',
      accentColor: '#00D4AA',
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
        </svg>
      )
    }
  ]

  const rightCards = [
    {
      title: 'BA Intelligence',
      desc: 'Requirement gaps detected and flagged as your team speaks',
      top: '18%',
      right: '5%',
      animClass: 'float-r1-anim',
      accentColor: '#8B5CF6',
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
          <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    },
    {
      title: 'Sprint Analytics',
      desc: 'Retrospective insights and velocity trends auto-extracted per sprint',
      top: '42%',
      right: '7%',
      animClass: 'float-r2-anim',
      accentColor: '#8B5CF6',
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
          <path d="M18 20V10M12 20V4M6 20v-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    },
    {
      title: 'Visual Thread',
      desc: 'Link decisions and action items across meetings into a timeline',
      top: '66%',
      right: '4%',
      animClass: 'float-r3-anim',
      accentColor: '#8B5CF6',
      svg: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
          <circle cx="12" cy="5" r="3" />
          <circle cx="5" cy="19" r="3" />
          <circle cx="19" cy="19" r="3" />
          <path d="M5 16V9a3 3 0 013-3h8a3 3 0 013 3v7" strokeLinecap="round" />
        </svg>
      )
    }
  ]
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
    <div className={`font-sans-humanist min-h-screen w-screen flex items-center justify-center relative overflow-hidden transition-colors duration-500 select-none ${
      theme === 'dark' ? 'bg-[#0B0F19]' : 'bg-[#F4F6FA]'
    }`}>
      
      {/* ── Typography & animations injection ── */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@200;300;400;500;600;700;800&family=Inter:wght@300;400;500;600;700&display=swap');
        
        .font-sans-humanist {
          font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
        }

        @keyframes auth-check-circle {
          from { stroke-dashoffset: 157; }
          to   { stroke-dashoffset: 0; }
        }
        @keyframes auth-check-mark {
          from { stroke-dashoffset: 40; }
          to   { stroke-dashoffset: 0; }
        }
        @keyframes auth-form-shake {
          0%, 100% { transform: translateX(0); }
          16%       { transform: translateX(-7px); }
          33%       { transform: translateX(7px); }
          50%       { transform: translateX(-6px); }
          66%       { transform: translateX(6px); }
          83%       { transform: translateX(-3px); }
        }
        .animate-auth-form-shake {
          animation: auth-form-shake 420ms ease-in-out;
        }

        /* Floating animations */
        @keyframes float-l1 {
          0% { transform: translateY(-8px); }
          100% { transform: translateY(8px); }
        }
        @keyframes float-l2 {
          0% { transform: translateY(-8px); }
          100% { transform: translateY(8px); }
        }
        @keyframes float-l3 {
          0% { transform: translateY(-8px); }
          100% { transform: translateY(8px); }
        }
        @keyframes float-r1 {
          0% { transform: translateY(-8px); }
          100% { transform: translateY(8px); }
        }
        @keyframes float-r2 {
          0% { transform: translateY(-8px); }
          100% { transform: translateY(8px); }
        }
        @keyframes float-r3 {
          0% { transform: translateY(-8px); }
          100% { transform: translateY(8px); }
        }

        .float-l1-anim { animation: float-l1 4.2s ease-in-out alternate infinite; animation-delay: 0.8s; }
        .float-l2-anim { animation: float-l2 5.0s ease-in-out alternate infinite; animation-delay: 1.6s; }
        .float-l3-anim { animation: float-l3 3.8s ease-in-out alternate infinite; animation-delay: 2.3s; }
        .float-r1-anim { animation: float-r1 4.6s ease-in-out alternate infinite; animation-delay: 1.1s; }
        .float-r2-anim { animation: float-r2 3.6s ease-in-out alternate infinite; animation-delay: 1.9s; }
        .float-r3-anim { animation: float-r3 5.2s ease-in-out alternate infinite; animation-delay: 1.4s; }

        .floating-card-wrapper {
          position: absolute;
          z-index: 5;
          transition: opacity 0.5s ease;
        }

        @media (max-width: 1100px) {
          .floating-card-wrapper {
            display: none !important;
          }
        }

        /* Card glass styling */
        .glass-card {
          width: 220px;
          border-radius: 16px;
          padding: 12px 14px;
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          display: flex;
          align-items: flex-start;
          gap: 10px;
          text-align: left;
          border: 1px solid transparent;
          background-clip: padding-box, border-box;
          background-origin: padding-box, border-box;
        }

        .glass-card-light {
          background-image: linear-gradient(to bottom, rgba(255, 255, 255, 0.65), rgba(255, 255, 255, 0.65)), linear-gradient(135deg, rgba(139, 92, 246, 0.3), rgba(0, 212, 170, 0.3));
          box-shadow: 0 8px 32px rgba(139, 92, 246, 0.10);
        }

        .glass-card-dark {
          background-image: linear-gradient(to bottom, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.06)), linear-gradient(135deg, rgba(139, 92, 246, 0.3), rgba(0, 212, 170, 0.3));
          box-shadow: 0 8px 32px rgba(139, 92, 246, 0.10);
        }

        .hover-lift-card {
          cursor: default;
        }

        .hover-lift-card:hover {
          animation-play-state: paused !important;
          transform: translateY(-6px) scale(1.03) !important;
        }

        .hover-lift-card-light:hover {
          box-shadow: 0 16px 40px rgba(139, 92, 246, 0.22) !important;
        }

        .hover-lift-card-dark:hover {
          box-shadow: 0 16px 40px rgba(139, 92, 246, 0.25) !important;
        }
      `}</style>

      {/* ── Left side floating cards ── */}
      {leftCards.map((card, index) => (
        <div
          key={`left-${index}`}
          className="floating-card-wrapper"
          style={{ top: card.top, left: card.left }}
        >
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: index * 0.12, ease: 'easeOut' }}
            className={`hover-lift-card ${card.animClass}`}
          >
            <div className={`glass-card ${theme === 'light' ? 'glass-card-light hover-lift-card-light' : 'glass-card-dark hover-lift-card-dark'}`}>
              <div 
                className="h-7 w-7 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `${card.accentColor}1F`, // ~12% opacity tint
                  color: theme === 'light' ? (card.accentColor === '#00D4AA' ? '#0F766E' : '#6D28D9') : card.accentColor
                }}
              >
                {card.svg}
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className={`text-[13px] font-bold truncate ${theme === 'light' ? 'text-[#1A1A2E]' : 'text-[#F0F0FF]'}`}>
                  {card.title}
                </span>
                <span className={`text-[11px] leading-snug line-clamp-2 ${theme === 'light' ? 'text-slate-500/90' : 'text-white/50'}`}>
                  {card.desc}
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      ))}

      {/* ── Right side floating cards ── */}
      {rightCards.map((card, index) => (
        <div
          key={`right-${index}`}
          className="floating-card-wrapper"
          style={{ top: card.top, right: card.right }}
        >
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: index * 0.12, ease: 'easeOut' }}
            className={`hover-lift-card ${card.animClass}`}
          >
            <div className={`glass-card ${theme === 'light' ? 'glass-card-light hover-lift-card-light' : 'glass-card-dark hover-lift-card-dark'}`}>
              <div 
                className="h-7 w-7 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `${card.accentColor}1F`, // ~12% opacity tint
                  color: theme === 'light' ? (card.accentColor === '#00D4AA' ? '#0F766E' : '#6D28D9') : card.accentColor
                }}
              >
                {card.svg}
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className={`text-[13px] font-bold truncate ${theme === 'light' ? 'text-[#1A1A2E]' : 'text-[#F0F0FF]'}`}>
                  {card.title}
                </span>
                <span className={`text-[11px] leading-snug line-clamp-2 ${theme === 'light' ? 'text-slate-500/90' : 'text-white/50'}`}>
                  {card.desc}
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      ))}

      {/* ── Ambient Background Blur Shapes ── */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[10%] left-[20%] w-[350px] h-[350px] rounded-full bg-[#6366F1] opacity-[0.08] dark:opacity-[0.05] blur-[100px] animate-pulse" />
        <div className="absolute bottom-[15%] right-[20%] w-[400px] h-[400px] rounded-full bg-[#00D4AA] opacity-[0.08] dark:opacity-[0.03] blur-[120px] animate-pulse [animation-delay:2s]" />
      </div>

      {/* ── Centered Floating Authentication Card ── */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-[460px] mx-4"
      >
        {/* Theme switcher */}
        <div className="absolute -top-14 right-2 flex items-center">
          <button
            type="button"
            onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')}
            className={`h-9 w-9 rounded-full flex items-center justify-center border transition-all duration-300 ${
              theme === 'light'
                ? 'bg-white/80 border-slate-200/60 text-slate-600 hover:bg-slate-50 hover:text-slate-900 shadow-sm'
                : 'bg-slate-900/80 border-white/5 text-slate-400 hover:bg-slate-900 hover:text-white'
            }`}
            title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>

        {/* Floating Card Body */}
        <div className={`w-full rounded-[28px] border p-8 sm:p-10 transition-all duration-500 ${
          theme === 'light'
            ? 'bg-white/85 border-white/50 shadow-[0_20px_50px_rgba(99,102,241,0.04)] backdrop-blur-xl'
            : 'bg-[#0F172A]/75 border-white/5 shadow-[0_25px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl'
        }`}>
          
          {/* Logo & Headline */}
          <div className="flex flex-col items-center text-center mb-8">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-md shadow-indigo-500/10">
              <Mic className="h-5 w-5" />
            </div>
            <span className={`text-[10px] font-black tracking-widest uppercase mt-3 transition-colors ${
              theme === 'light' ? 'text-slate-400' : 'text-white/20'
            }`}>
              MEETING 360
            </span>
            <h1 className={`text-2xl font-bold tracking-tight mt-4 transition-colors ${
              theme === 'light' ? 'text-slate-900' : 'text-slate-50'
            }`}>
              {tab === 'signin' ? 'Welcome Back' : 'Create Account'}
            </h1>
            <p className={`mt-1.5 text-xs transition-colors font-medium leading-relaxed ${
              theme === 'light' ? 'text-slate-500' : 'text-slate-400'
            }`}>
              {tab === 'signin' ? 'Sign in to your Meeting 360 workspace.' : 'Start capturing meetings intelligently.'}
            </p>
          </div>

          {/* Segmented Control Switcher */}
          <div className={`relative flex rounded-xl p-1 mb-8 transition-colors ${
            theme === 'light' ? 'bg-slate-100/70' : 'bg-slate-900/60'
          }`}>
            <button
              type="button"
              onClick={() => switchTab('signin')}
              disabled={isDisabled}
              className={`relative z-10 flex-1 py-2 text-xs font-bold tracking-wide uppercase text-center transition-colors duration-300 ${
                tab === 'signin'
                  ? 'text-white'
                  : theme === 'light' ? 'text-slate-500 hover:text-slate-800' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchTab('signup')}
              disabled={isDisabled}
              className={`relative z-10 flex-1 py-2 text-xs font-bold tracking-wide uppercase text-center transition-colors duration-300 ${
                tab === 'signup'
                  ? 'text-white'
                  : theme === 'light' ? 'text-slate-500 hover:text-slate-800' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign Up
            </button>
            
            {/* Sliding Indigo/Purple Background */}
            <motion.div
              className="absolute top-1 bottom-1 rounded-lg bg-gradient-to-r from-[#6366F1] to-[#4F46E5] z-0 shadow-sm"
              style={{
                width: 'calc(50% - 4px)'
              }}
              animate={{
                left: tab === 'signin' ? '4px' : 'calc(50%)'
              }}
              transition={{
                type: 'spring',
                stiffness: 380,
                damping: 30
              }}
            />
          </div>

          {/* Success state view for sign up */}
          {signUpSuccess ? (
            <SuccessView onBack={() => { setSignUpSuccess(false); switchTab('signin') }} theme={theme} />
          ) : (
            <>
              {/* Form transition block */}
              <div className={shaking ? 'animate-auth-form-shake' : ''}>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={tab}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22, ease: 'easeInOut' }}
                  >
                    {tab === 'signin' ? (
                      /* ── Sign In Form ── */
                      <form onSubmit={handleSignIn} className="flex flex-col gap-4.5" noValidate>
                        <FloatingInput
                          id="si-email"
                          label="Email Address"
                          type="email"
                          value={siEmail}
                          onChange={setSiEmail}
                          autoComplete="email"
                          disabled={isDisabled}
                          theme={theme}
                        />
                        
                        <div>
                          <PasswordInput
                            id="si-password"
                            label="Password"
                            value={siPassword}
                            onChange={setSiPassword}
                            autoComplete="current-password"
                            disabled={isDisabled}
                            theme={theme}
                          />
                          
                          <div className="mt-2.5 flex justify-end">
                            <button
                              type="button"
                              className={`text-[10px] tracking-wider uppercase font-bold transition-colors ${
                                theme === 'light' ? 'text-slate-400 hover:text-[#6366F1]' : 'text-white/30 hover:text-[#8B5CF6]'
                              }`}
                              onClick={handleForgotPassword}
                              disabled={forgotLoading}
                            >
                              {forgotLoading ? 'Sending…' : 'Forgot password?'}
                            </button>
                          </div>
                        </div>

                        {error && tab === 'signin' && (
                          <p className="rounded-xl border border-red-500/10 bg-red-500/5 px-4 py-2.5 text-xs text-red-400 font-sans-humanist">
                            {error}
                          </p>
                        )}

                        <AuthSubmitButton isLoading={isLoading} label="Sign In" loadingLabel="Signing in..." theme={theme} />
                      </form>
                    ) : (
                      /* ── Sign Up Form ── */
                      <form onSubmit={handleSignUp} className="flex flex-col gap-4" noValidate>
                        <FloatingInput
                          id="su-name"
                          label="Full Name"
                          value={suName}
                          onChange={setSuName}
                          autoComplete="name"
                          disabled={isDisabled}
                          theme={theme}
                        />
                        <FloatingInput
                          id="su-email"
                          label="Email Address"
                          type="email"
                          value={suEmail}
                          onChange={setSuEmail}
                          autoComplete="email"
                          disabled={isDisabled}
                          theme={theme}
                        />
                        <PasswordInput
                          id="su-password"
                          label="Password"
                          value={suPassword}
                          onChange={setSuPassword}
                          autoComplete="new-password"
                          disabled={isDisabled}
                          theme={theme}
                        />
                        <PasswordInput
                          id="su-confirm"
                          label="Confirm Password"
                          value={suConfirm}
                          onChange={setSuConfirm}
                          autoComplete="new-password"
                          disabled={isDisabled}
                          theme={theme}
                        />
                        <FloatingInput
                          id="su-org"
                          label="Organization (optional)"
                          value={suOrg}
                          onChange={setSuOrg}
                          autoComplete="organization"
                          disabled={isDisabled}
                          theme={theme}
                        />

                        {error && tab === 'signup' && (
                          <p className="rounded-xl border border-red-500/10 bg-red-500/5 px-4 py-2.5 text-xs text-red-400 font-sans-humanist">
                            {error}
                          </p>
                        )}

                        <AuthSubmitButton isLoading={isLoading} label="Create Account" loadingLabel="Creating account..." theme={theme} />
                      </form>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Divider + Social login row */}
              <div className="mt-7">
                <div className="relative flex items-center gap-3">
                  <div className={`h-px flex-1 ${theme === 'light' ? 'bg-slate-200/60' : 'bg-white/5'}`} />
                  <span className={`text-[10px] tracking-widest uppercase font-bold ${
                    theme === 'light' ? 'text-slate-400' : 'text-white/20'
                  }`}>
                    or
                  </span>
                  <div className={`h-px flex-1 ${theme === 'light' ? 'bg-slate-200/60' : 'bg-white/5'}`} />
                </div>
                
                <button
                  type="button"
                  onClick={handleGoogle}
                  className={`mt-5 flex w-full items-center justify-center gap-2.5 rounded-full py-3 text-xs font-bold tracking-widest uppercase transition-all duration-300 active:scale-[0.98] border ${
                    theme === 'light'
                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 hover:shadow-sm'
                      : 'bg-slate-900/40 border-white/5 text-white hover:bg-slate-900/60 hover:border-white/10'
                  }`}
                >
                  <GoogleLogo />
                  Continue with Google
                </button>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className={`mt-8 text-center text-[10px] tracking-wider uppercase font-semibold transition-colors ${
          theme === 'light' ? 'text-slate-400' : 'text-white/20'
        }`}>
          Meeting 360 · Fristine Tech · Meeting intelligence platform
        </div>
      </motion.div>
    </div>
  )
}

// ── Submit button with shimmer & hover lift ───────────────────────────────

function AuthSubmitButton({ isLoading, label, loadingLabel, theme }: { isLoading: boolean; label: string; loadingLabel: string; theme: 'light' | 'dark' }) {
  return (
    <button
      type="submit"
      disabled={isLoading}
      className={`relative mt-2.5 w-full overflow-hidden rounded-full py-3.5 text-xs font-bold tracking-widest uppercase text-white transition-all duration-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 flex items-center justify-center gap-2 ${
        theme === 'light'
          ? 'bg-gradient-to-r from-[#6366F1] to-[#4F46E5] hover:brightness-105 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-indigo-500/10'
          : 'bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] hover:brightness-105 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-purple-500/20'
      }`}
    >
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
