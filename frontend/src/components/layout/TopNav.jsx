import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bell,
  Check,
  ChevronDown,
  Eye,
  FilePlus2,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react'

function getInitials(name = 'Faculty') {
  const parts = name
    .replace(/^Prof\.\s*/i, '')
    .trim()
    .split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatClock(seconds) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export default function TopNav({
  user,
  courses,
  selectedCourseId,
  onSelectCourse,
  isSyncing,
  zenFocus,
  onToggleZenFocus,
  atRiskStudents,
  onSelectPriorityStudent,
  onOpenCreateModal,
}) {
  const [courseMenuOpen, setCourseMenuOpen] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [showTimerMenu, setShowTimerMenu] = useState(false)

  // Classroom Timer State (45:00 default, 15:00 quiz preset)
  const [presetSeconds, setPresetSeconds] = useState(45 * 60)
  const [secondsLeft, setSecondsLeft] = useState(45 * 60)
  const [timerRunning, setTimerRunning] = useState(false)

  const courseDropdownRef = useRef(null)
  const timerRef = useRef(null)
  const notifRef = useRef(null)

  useEffect(() => {
    if (!timerRunning) return undefined
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [timerRunning])

  useEffect(() => {
    const onPointerDown = (e) => {
      if (courseDropdownRef.current && !courseDropdownRef.current.contains(e.target)) {
        setCourseMenuOpen(false)
      }
      if (timerRef.current && !timerRef.current.contains(e.target)) {
        setShowTimerMenu(false)
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setCourseMenuOpen(false)
        setShowTimerMenu(false)
        setShowNotifications(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const applyTimerPreset = (minutes) => {
    setTimerRunning(false)
    setPresetSeconds(minutes * 60)
    setSecondsLeft(minutes * 60)
  }

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0] || null
  const alertCount = atRiskStudents?.length || 0

  return (
    <header className="relative flex flex-wrap items-center justify-between gap-4 pb-1">
      {/* Subtle Top Progress Shimmer Bar while course data syncs */}
      <AnimatePresence>
        {isSyncing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-x-0 -top-2 h-1 overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--accent-soft-bg)' }}
            aria-label="Syncing course data"
          >
            <motion.div
              animate={{ x: ['-100%', '220%'] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="h-full w-1/2 rounded-full"
              style={{
                background: 'linear-gradient(90deg, transparent, #4B89DC, #38BDF8, transparent)',
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Left: Calm Greeting + Active Pill + Custom Apple-Style Course Dropdown */}
      <div>
        <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
          Welcome, {user?.full_name || 'Prof. Ananya Deshmukh'}!
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
            style={{
              backgroundColor: 'var(--success-bg)',
              color: 'var(--success-text)',
              border: '1px solid var(--success-border)',
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: 'var(--success-text)' }}
              aria-hidden="true"
            />
            Active
          </span>

          {user?.teacher_id && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
              style={{
                backgroundColor: 'var(--accent-soft-bg)',
                color: 'var(--accent-soft-text)',
                border: '1px solid var(--accent-soft-border)',
              }}
            >
              {user.teacher_id} • {user.designation || 'Faculty'}
            </span>
          )}

          {/* Custom Animated Framer Motion Course Dropdown */}
          {courses.length > 0 && (
            <div ref={courseDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setCourseMenuOpen((prev) => !prev)}
                aria-haspopup="listbox"
                aria-expanded={courseMenuOpen}
                aria-label="Select active course"
                className="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition hover:opacity-95"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  boxShadow: 'var(--shadow-sub)',
                }}
              >
                <span style={{ color: 'var(--accent-soft-text)' }}>{activeCourse?.code}</span>
                <span className="max-w-[200px] truncate">{activeCourse?.title}</span>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft-bg)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  {activeCourse?.student_count}
                </span>
                <motion.span
                  animate={{ rotate: courseMenuOpen ? 180 : 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="inline-flex"
                >
                  <ChevronDown className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
                </motion.span>
              </button>

              <AnimatePresence>
                {courseMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -6 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    role="listbox"
                    aria-label="Course options"
                    className="hub-surface absolute left-0 top-10 z-40 w-80 p-2 shadow-2xl"
                  >
                    {courses.map((c) => {
                      const isSelected = c.id === selectedCourseId
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            onSelectCourse(c.id)
                            setCourseMenuOpen(false)
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left text-xs transition"
                          style={{
                            backgroundColor: isSelected ? 'var(--accent-soft-bg)' : 'transparent',
                            color: isSelected ? 'var(--accent-soft-text)' : 'var(--text-primary)',
                          }}
                        >
                          <div className="min-w-0">
                            <p className="font-extrabold">
                              {c.code} — {c.title}
                            </p>
                            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              {c.schedule}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {c.student_count} learners
                            </span>
                            {isSelected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          </div>
                        </button>
                      )
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {/* Right: Classroom Timer Pill, Zen Focus Toggle, New Quiz CTA, Notification Bell, Avatar */}
      <div className="relative flex flex-wrap items-center gap-2.5">
        {/* Classroom Timer Pill */}
        <div ref={timerRef} className="relative">
          <button
            type="button"
            onClick={() => setShowTimerMenu((prev) => !prev)}
            aria-label="Classroom timer controls"
            aria-expanded={showTimerMenu}
            className="hub-surface flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition hover:opacity-90"
            style={{
              borderRadius: '9999px',
              backgroundColor: timerRunning ? 'var(--accent-soft-bg)' : 'var(--bg-surface)',
              color: timerRunning ? 'var(--accent-soft-text)' : 'var(--text-primary)',
            }}
          >
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-mono-telemetry">{formatClock(secondsLeft)}</span>
          </button>

          <AnimatePresence>
            {showTimerMenu && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -6 }}
                transition={{ duration: 0.18 }}
                className="hub-surface absolute right-0 top-12 z-40 w-64 space-y-3 p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">Classroom Timer</span>
                  <span className="font-mono-telemetry text-sm font-extrabold" style={{ color: 'var(--accent-soft-text)' }}>
                    {formatClock(secondsLeft)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => applyTimerPreset(45)}
                    className="hub-elevated py-1.5 text-xs font-bold"
                  >
                    45:00 Lecture
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTimerPreset(15)}
                    className="hub-elevated py-1.5 text-xs font-bold"
                  >
                    15:00 Quiz
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="hub-btn-primary flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-bold"
                  >
                    {timerRunning ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Start</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false)
                      setSecondsLeft(presetSeconds)
                    }}
                    aria-label="Reset timer"
                    className="hub-elevated p-2"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Zen Focus Mode Toggle */}
        <button
          type="button"
          onClick={onToggleZenFocus}
          aria-pressed={zenFocus}
          title="Toggle distraction-free Zen Focus mode"
          className="hub-surface hidden items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition hover:opacity-90 lg:inline-flex"
          style={{
            borderRadius: '9999px',
            backgroundColor: zenFocus ? 'var(--accent-soft-bg)' : 'var(--bg-surface)',
            color: zenFocus ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
          }}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{zenFocus ? 'Exit Focus' : 'Focus'}</span>
        </button>

        {/* Quick Create Quiz CTA */}
        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={onOpenCreateModal}
          className="hub-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold"
        >
          <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New Quiz</span>
        </motion.button>

        {/* Notification Bell */}
        <div ref={notifRef} className="sm:relative">
          <button
            type="button"
            onClick={() => setShowNotifications((prev) => !prev)}
            aria-label={`Student support alerts (${alertCount})`}
            aria-expanded={showNotifications}
            className="hub-surface relative flex h-10 w-10 items-center justify-center rounded-full transition hover:opacity-85"
            style={{ borderRadius: '9999px' }}
          >
            <Bell className="h-4 w-4" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            {alertCount > 0 && (
              <span
                className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-white"
                style={{ backgroundColor: 'var(--accent-bg)' }}
              >
                {alertCount}
              </span>
            )}
          </button>

          <AnimatePresence>
            {showNotifications && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="hub-surface absolute right-0 top-full z-40 mt-2 w-80 max-w-full p-4 shadow-2xl sm:max-w-none"
                role="region"
                aria-label="Students Needing Support"
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-xs font-extrabold">Students Needing Support</p>
                  <span className="text-[11px] font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                    {alertCount} learners
                  </span>
                </div>
                {alertCount === 0 && <p className="text-xs">No support alerts for this course.</p>}
                <ul className="max-h-60 space-y-2 overflow-y-auto">
                  {(atRiskStudents || []).slice(0, 6).map((st) => (
                    <li key={st.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNotifications(false)
                          onSelectPriorityStudent(st)
                        }}
                        className="hub-elevated w-full p-2.5 text-left text-xs transition hover:opacity-90"
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span>
                            {st.roll_number} • {st.full_name}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px]"
                            style={{
                              backgroundColor:
                                st.risk_level === 'critical' ? 'var(--danger-bg)' : 'var(--warning-bg)',
                              color:
                                st.risk_level === 'critical' ? 'var(--danger-text)' : 'var(--warning-text)',
                            }}
                          >
                            {st.risk_level === 'critical' ? 'Priority' : 'Check-in'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {st.risk_reasons.slice(0, 2).join(' • ')}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Circular Avatar */}
        <div
          className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-extrabold shadow-sm"
          style={{
            backgroundColor: 'var(--accent-soft-bg)',
            color: 'var(--accent-soft-text)',
            border: '2px solid var(--accent-soft-border)',
          }}
          title={user?.full_name || 'Faculty'}
          aria-label={`Signed in as ${user?.full_name || 'Faculty'}`}
        >
          {getInitials(user?.full_name)}
        </div>
      </div>
    </header>
  )
}
