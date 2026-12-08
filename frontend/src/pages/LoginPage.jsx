import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  BadgeCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import AcademicEmblem3D from '../components/common/AcademicEmblem3D'

const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Artificial Intelligence & Machine Learning',
  'Cybersecurity & Cloud Systems',
  'Electronics & Communication Engineering',
  'Design & Inclusive Computing',
]

const DESIGNATIONS = [
  'Assistant Professor',
  'Associate Professor',
  'Professor',
  'Senior Lecturer',
  'Lab Instructor',
  'Academic Admin',
]

const CAMPUSES = ['Rajpura Campus (Punjab)', 'Baddi Campus (Himachal Pradesh)']

export default function LoginPage() {
  const { user, login, register, verifyEmailOtp, resendEmailOtp } = useAuth()
  const [mode, setMode] = useState('login') // 'login' | 'register' | 'otp'

  // Login State
  const [teacherId, setTeacherId] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // Full Faculty Registration State
  const [regForm, setRegForm] = useState({
    teacher_id: '',
    full_name: '',
    email: '',
    phone_number: '',
    department: DEPARTMENTS[0],
    designation: DESIGNATIONS[0],
    campus: CAMPUSES[0],
    subjects_taught: '',
    password: '',
    confirm_password: '',
    invite_code: '',
  })

  // Email OTP State
  const [otpEmail, setOtpEmail] = useState('')
  const [otpTeacherId, setOtpTeacherId] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpChannelInfo, setOtpChannelInfo] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  const handleLoginSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMsg('')
    setInfoMsg('')
    try {
      await login(email.trim(), password, teacherId.trim())
    } catch (err) {
      const status = err.response?.status
      const detail = err.response?.data?.detail || 'Invalid credentials.'
      if (status === 403 && detail.toLowerCase().includes('email verification pending')) {
        setOtpEmail(email.trim())
        setOtpTeacherId(teacherId.trim())
        setMode('otp')
        setInfoMsg('Your email is not verified yet. Enter your OTP or click Resend OTP.')
        return
      }
      if (status === 429) {
        setErrorMsg(detail || 'Too many login attempts detected. Please wait 60 seconds.')
      } else {
        setErrorMsg(detail)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleRegisterSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMsg('')
    setInfoMsg('')
    if (regForm.password !== regForm.confirm_password) {
      setErrorMsg('Password and Confirm Password must match.')
      setSubmitting(false)
      return
    }
    try {
      const res = await register({
        ...regForm,
        teacher_id: regForm.teacher_id.trim().toUpperCase(),
        full_name: regForm.full_name.trim(),
        email: regForm.email.trim(),
        phone_number: regForm.phone_number.trim(),
        subjects_taught: regForm.subjects_taught.trim() || 'CS201',
        role: 'teacher',
      })
      setOtpEmail(res.email)
      setOtpTeacherId(res.teacher_id)
      setOtpChannelInfo(
        res.email_delivered
          ? 'Check your email for the verification code.'
          : res.delivery_channel === 'dev-console-log'
            ? 'Local demo mode. Retrieve the verification code from the backend terminal.'
            : 'Email delivery is unavailable. Try Resend OTP or contact your administrator.'
      )
      setMode('otp')
      setInfoMsg(res.message)
    } catch (err) {
      const detail = err.response?.data?.detail
      if (Array.isArray(detail)) {
        setErrorMsg(detail.map((d) => d.msg).join(' • '))
      } else {
        setErrorMsg(detail || 'Faculty registration failed. Verify your Teacher ID.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleOtpSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMsg('')
    try {
      await verifyEmailOtp(otpEmail.trim(), otpCode.trim())
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Invalid or expired 6-digit OTP.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResendOtp = async () => {
    if (!otpEmail) return
    setSubmitting(true)
    setErrorMsg('')
    try {
      const res = await resendEmailOtp(otpEmail.trim())
      setOtpChannelInfo(
        res.email_delivered
          ? 'Check your email for the new verification code.'
          : res.delivery_channel === 'dev-console-log'
            ? 'Local demo mode. Retrieve the new code from the backend terminal.'
            : 'Email delivery is unavailable. Try Resend OTP or contact your administrator.'
      )
      setInfoMsg(res.message)
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Unable to resend OTP right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const fillDemoCredentials = () => {
    setTeacherId('CU-FAC-1001')
    setEmail('prof.ananya@chitkara.edu.in')
    setPassword('SecureHub#2026!')
    setErrorMsg('')
    setInfoMsg('')
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className={`hub-surface w-full p-7 sm:p-9 ${mode === 'register' ? 'max-w-2xl' : 'max-w-md'}`}>
        {/* Chitkara TestPad Institutional Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <AcademicEmblem3D size={50} />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
                  Chitkara TestPad • Academic Hub
                </h1>
              </div>
              <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Verified Faculty Registry &amp; Email OTP Authentication
              </p>
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider"
            style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)' }}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Zero-Trust
          </span>
        </div>

        {/* Mode Switcher */}
        {mode !== 'otp' && (
          <div
            className="mb-6 grid grid-cols-2 gap-2 rounded-2xl p-1.5"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition"
              style={{
                backgroundColor: mode === 'login' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'login' ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
                boxShadow: mode === 'login' ? 'var(--shadow-sub)' : 'none',
              }}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Faculty Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition"
              style={{
                backgroundColor: mode === 'register' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'register' ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
                boxShadow: mode === 'register' ? 'var(--shadow-sub)' : 'none',
              }}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Faculty Registration</span>
            </button>
          </div>
        )}

        {/* LOGIN FORM */}
        {mode === 'login' && (
          <>
            <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-tid" className="mb-1.5 block text-xs font-bold">
                  Authorized Teacher ID
                </label>
                <input
                  id="login-tid"
                  type="text"
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  placeholder="CU-FAC-1001"
                  className="hub-input w-full px-3.5 py-2.5 text-sm uppercase"
                />
              </div>

              <div>
                <label htmlFor="login-email" className="mb-1.5 block text-xs font-bold">
                  Institutional Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prof.ananya@chitkara.edu.in"
                  className="hub-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-1.5 block text-xs font-bold">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="hub-input w-full px-3.5 py-2.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl p-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--danger-bg)',
                    border: '1px solid var(--danger-border)',
                    color: 'var(--danger-text)',
                  }}
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="hub-btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-60"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Verifying Faculty Session...' : 'Sign In to TestPad'}</span>
              </button>
            </form>

            {import.meta.env.VITE_ENABLE_DEMO_LOGIN !== 'false' && <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={fillDemoCredentials}
                className="w-full rounded-2xl py-2.5 text-xs font-bold transition hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent-soft-bg)',
                  color: 'var(--accent-soft-text)',
                  border: '1px solid var(--accent-soft-border)',
                }}
              >
                Autofill Verified Faculty (CU-FAC-1001 • prof.ananya@chitkara.edu.in)
              </button>
            </div>}
          </>
        )}

        {/* FULL CHITKARA TESTPAD REGISTRATION FORM */}
        {mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div
              className="flex items-start gap-2 rounded-2xl p-3 text-xs"
              style={{
                backgroundColor: 'var(--accent-soft-bg)',
                color: 'var(--accent-soft-text)',
                border: '1px solid var(--accent-soft-border)',
              }}
            >
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Only pre-approved backend <strong>Teacher IDs</strong> (e.g., <code>CU-FAC-1002</code>,{' '}
                <code>CU-FAC-1003</code>, <code>CU-FAC-2026</code>) can register. Email OTP verification is mandatory.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-tid" className="mb-1 block text-xs font-bold">
                  Teacher / Employee ID *
                </label>
                <input
                  id="reg-tid"
                  type="text"
                  required
                  value={regForm.teacher_id}
                  onChange={(e) => setRegForm({ ...regForm, teacher_id: e.target.value })}
                  placeholder="CU-FAC-1002"
                  className="hub-input w-full px-3 py-2 text-xs uppercase"
                />
              </div>

              <div>
                <label htmlFor="reg-name" className="mb-1 block text-xs font-bold">
                  Full Faculty Name *
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={regForm.full_name}
                  onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
                  placeholder="Prof. Vikram Sethi"
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="mb-1 block text-xs font-bold">
                  Institutional Email (OTP will be sent here) *
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="vikram.sethi@chitkara.edu.in"
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="reg-phone" className="mb-1 block text-xs font-bold">
                  Mobile Number *
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={regForm.phone_number}
                  onChange={(e) => setRegForm({ ...regForm, phone_number: e.target.value })}
                  placeholder="+919876543210"
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="reg-campus" className="mb-1 block text-xs font-bold">
                  University Campus *
                </label>
                <select
                  id="reg-campus"
                  value={regForm.campus}
                  onChange={(e) => setRegForm({ ...regForm, campus: e.target.value })}
                  className="hub-input w-full px-3 py-2 text-xs font-semibold"
                >
                  {CAMPUSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reg-dept" className="mb-1 block text-xs font-bold">
                  Department *
                </label>
                <select
                  id="reg-dept"
                  value={regForm.department}
                  onChange={(e) => setRegForm({ ...regForm, department: e.target.value })}
                  className="hub-input w-full px-3 py-2 text-xs font-semibold"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reg-desig" className="mb-1 block text-xs font-bold">
                  Designation *
                </label>
                <select
                  id="reg-desig"
                  value={regForm.designation}
                  onChange={(e) => setRegForm({ ...regForm, designation: e.target.value })}
                  className="hub-input w-full px-3 py-2 text-xs font-semibold"
                >
                  {DESIGNATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reg-subjects" className="mb-1 block text-xs font-bold">
                  Subjects / Courses Taught *
                </label>
                <input
                  id="reg-subjects"
                  type="text"
                  required
                  value={regForm.subjects_taught}
                  onChange={(e) => setRegForm({ ...regForm, subjects_taught: e.target.value })}
                  placeholder="Data Structures & Algorithms"
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="reg-pass" className="mb-1 block text-xs font-bold">
                  Password (min 10 chars) *
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  required
                  minLength={10}
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  placeholder="Strong password"
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="reg-cpass" className="mb-1 block text-xs font-bold">
                  Confirm Password *
                </label>
                <input
                  id="reg-cpass"
                  type="password"
                  required
                  minLength={10}
                  value={regForm.confirm_password}
                  onChange={(e) => setRegForm({ ...regForm, confirm_password: e.target.value })}
                  placeholder="Re-enter password"
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-invite" className="mb-1 block text-xs font-bold">Faculty invite code (if provided)</label>
              <input id="reg-invite" type="password" maxLength={64} autoComplete="off" className="hub-input w-full px-3 py-2 text-xs"
                value={regForm.invite_code} onChange={(e) => setRegForm({ ...regForm, invite_code: e.target.value })} />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl p-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  border: '1px solid var(--danger-border)',
                  color: 'var(--danger-text)',
                }}
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="hub-btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Validating Teacher ID & Sending OTP...' : 'Register & Send Email OTP'}</span>
            </button>
          </form>
        )}

        {/* 6-DIGIT EMAIL OTP VERIFICATION SCREEN */}
        {mode === 'otp' && (
          <form onSubmit={handleOtpSubmit} className="space-y-4">
            <div
              className="space-y-1 rounded-2xl p-3.5 text-xs"
              style={{
                backgroundColor: 'var(--success-bg)',
                border: '1px solid var(--success-border)',
                color: 'var(--success-text)',
              }}
            >
              <div className="flex items-center gap-2 font-extrabold">
                <MailCheck className="h-4 w-4" aria-hidden="true" />
                <span>Email OTP Verification Required</span>
              </div>
              <p>
                Account: <strong>{otpEmail}</strong> {otpTeacherId ? `(${otpTeacherId})` : ''}
              </p>
              {otpChannelInfo && <p className="text-[11px] opacity-90">{otpChannelInfo}</p>}
            </div>

            {infoMsg && (
              <p className="text-xs font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
                {infoMsg}
              </p>
            )}

            <div>
              <label htmlFor="otp-code" className="mb-1.5 block text-xs font-bold">
                Enter 6-Digit Verification OTP
              </label>
              <input
                id="otp-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="hub-input w-full px-4 py-3 text-center text-lg font-extrabold tracking-[0.4em]"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl p-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  border: '1px solid var(--danger-border)',
                  color: 'var(--danger-text)',
                }}
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || otpCode.length !== 6}
              className="hub-btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Verifying OTP...' : 'Verify Email & Launch Workspace'}</span>
            </button>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={submitting}
                className="hub-muted flex items-center gap-1.5 px-3 py-2 text-xs font-bold"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resend OTP</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setErrorMsg('')
                  setInfoMsg('')
                }}
                className="flex items-center gap-1 text-xs font-bold underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Sign In</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}
