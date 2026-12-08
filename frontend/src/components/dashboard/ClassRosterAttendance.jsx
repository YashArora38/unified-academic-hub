import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Mail,
  Search,
  Send,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react'
import apiClient from '../../api/client'

const STATUS_ACTIONS = [
  { key: 'present', label: 'Present', shortLabel: 'P', Icon: Check },
  { key: 'late', label: 'Late', shortLabel: 'L', Icon: Clock },
  { key: 'absent', label: 'Absent', shortLabel: 'A', Icon: X },
]

function RiskBadge({ level }) {
  const styles = {
    critical: {
      bg: 'var(--danger-bg)',
      border: 'var(--danger-border)',
      text: 'var(--danger-text)',
      label: 'Priority Care',
    },
    watch: {
      bg: 'var(--warning-bg)',
      border: 'var(--warning-border)',
      text: 'var(--warning-text)',
      label: 'Check-in',
    },
    on_track: {
      bg: 'var(--success-bg)',
      border: 'var(--success-border)',
      text: 'var(--success-text)',
      label: 'On Track',
    },
  }[level]

  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold"
      style={{
        backgroundColor: styles.bg,
        border: `1px solid ${styles.border}`,
        color: styles.text,
      }}
    >
      {styles.label}
    </span>
  )
}

export default function ClassRosterAttendance({
  courseId,
  students,
  sessionDate,
  onChangeDate,
  onMarkSingle,
  onMarkAllPresent,
  onEnrollStudent,
  savingAttendance,
  initialRiskFilter = 'all',
  alertStudent,
  onNotify,
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [riskFilter, setRiskFilter] = useState(initialRiskFilter)
  const [accommFilter, setAccommFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [pageSize, setPageSize] = useState(15)
  const [page, setPage] = useState(1)

  // Holistic Slide-Over Drawer State
  const [drawerStudent, setDrawerStudent] = useState(null)
  const [noteText, setNoteText] = useState(
    'Just checking in—you are making steady progress. Please let me know if you need any inclusive accommodations or extra support before the next assessment.'
  )
  const [sendingNote, setSendingNote] = useState(false)
  const [noteSentFeedback, setNoteSentFeedback] = useState('')

  // Enroll New Student Modal State
  const [showEnrollModal, setShowEnrollModal] = useState(false)
  const [enrollForm, setEnrollForm] = useState({
    roll_number: '',
    full_name: '',
    email: '',
    accommodations: '',
    learning_profile_notes: '',
  })
  const [enrolling, setEnrolling] = useState(false)
  const [enrollError, setEnrollError] = useState('')

  useEffect(() => {
    setRiskFilter(initialRiskFilter)
    setPage(1)
    if (alertStudent) setDrawerStudent(alertStudent)
  }, [initialRiskFilter, alertStudent])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && drawerStudent) {
        setDrawerStudent(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerStudent])

  const accommodationOptions = useMemo(() => {
    const set = new Set()
    students.forEach((s) => s.accommodations.forEach((a) => set.add(a)))
    return Array.from(set).sort()
  }, [students])

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return students.filter((st) => {
      if (q) {
        const hit =
          st.full_name.toLowerCase().includes(q) ||
          st.roll_number.toLowerCase().includes(q) ||
          st.email.toLowerCase().includes(q)
        if (!hit) return false
      }
      if (riskFilter === 'support' && st.risk_level === 'on_track') return false
      if (riskFilter !== 'all' && riskFilter !== 'support' && st.risk_level !== riskFilter) {
        return false
      }
      if (statusFilter !== 'all' && st.latest_attendance_status !== statusFilter) return false
      if (accommFilter === 'accommodated' && st.accommodations.length === 0) return false
      if (accommFilter === 'standard' && st.accommodations.length > 0) return false
      if (
        accommFilter !== 'all' &&
        accommFilter !== 'accommodated' &&
        accommFilter !== 'standard' &&
        !st.accommodations.includes(accommFilter)
      ) {
        return false
      }
      return true
    })
  }, [students, searchQuery, riskFilter, accommFilter, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedStudents = filteredStudents.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  )

  const handleFilterChange = (setter) => (value) => {
    setter(value)
    setPage(1)
  }

  const handleSendEncouragingNote = async (e) => {
    e.preventDefault()
    if (!drawerStudent || !courseId || !noteText.trim()) return
    setSendingNote(true)
    setNoteSentFeedback('')
    try {
      await apiClient.post('/comms/message', {
        course_id: courseId,
        student_id: drawerStudent.id,
        subject: 'Encouragement & Support Note',
        body: noteText.trim(),
        send_email: true,
      })
      setNoteSentFeedback(`Note recorded for ${drawerStudent.full_name} and copied to the demo mail outbox.`)
      onNotify?.('Encouraging note recorded.')
    } catch {
      setNoteSentFeedback('Could not record the note. Try again.')
    } finally {
      setSendingNote(false)
    }
  }

  const handleEnrollSubmit = async (e) => {
    e.preventDefault()
    if (!onEnrollStudent) return
    setEnrolling(true)
    setEnrollError('')
    try {
      const accList = enrollForm.accommodations
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      await onEnrollStudent({
        roll_number: enrollForm.roll_number.trim(),
        full_name: enrollForm.full_name.trim(),
        email: enrollForm.email.trim(),
        accommodations: accList,
        learning_profile_notes: enrollForm.learning_profile_notes.trim(),
      })
      setEnrollForm({
        roll_number: '',
        full_name: '',
        email: '',
        accommodations: '',
        learning_profile_notes: '',
      })
      setShowEnrollModal(false)
    } catch (err) {
      const detail = err.response?.data?.detail
      setEnrollError(
        Array.isArray(detail) ? detail.map((d) => d.msg).join(' • ') : detail || 'Failed to enroll student.'
      )
    } finally {
      setEnrolling(false)
    }
  }

  return (
    <>
      <section className="hub-surface p-6 sm:p-7" aria-labelledby="roster-heading">
        {/* Header + Bulk Actions */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="roster-heading" className="text-base font-extrabold tracking-tight">
              Students &amp; 1-Click Attendance
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Showing <span className="font-bold">{filteredStudents.length}</span> of{' '}
              <span className="font-bold">{students.length}</span> learners • Click any student for holistic profile
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold">
              <span style={{ color: 'var(--text-secondary)' }}>Session:</span>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => onChangeDate(e.target.value)}
                className="hub-input px-3 py-1.5 text-xs font-semibold"
                aria-label="Attendance session date"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setEnrollError('')
                setShowEnrollModal(true)
              }}
              className="hub-elevated flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>Enroll Student</span>
            </button>
            <button
              type="button"
              disabled={savingAttendance || filteredStudents.length === 0}
              onClick={() => onMarkAllPresent(filteredStudents.map((s) => s.id))}
              className="hub-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-60"
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {savingAttendance
                  ? 'Saving...'
                  : `Mark ${filteredStudents.length === students.length ? 'All' : 'Filtered'} Present`}
              </span>
            </button>
          </div>
        </div>

        {/* Search & Multi-Facet Filters */}
        <div
          className="mb-5 grid grid-cols-1 gap-3 border-y py-4 sm:grid-cols-2 lg:grid-cols-5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => handleFilterChange(setSearchQuery)(e.target.value)}
              placeholder="Search roll number (240101), name, or email..."
              aria-label="Search students"
              className="hub-input w-full py-2 pl-9 pr-3 text-xs"
            />
          </div>

          <select
            value={riskFilter}
            onChange={(e) => handleFilterChange(setRiskFilter)(e.target.value)}
            aria-label="Filter by support status"
            className="hub-input px-3 py-2 text-xs font-semibold"
          >
            <option value="all">Support Tier: All</option>
            <option value="support">Needs Support</option>
            <option value="critical">Priority Care Only</option>
            <option value="watch">Check-in Only</option>
            <option value="on_track">On Track Only</option>
          </select>

          <select
            value={accommFilter}
            onChange={(e) => handleFilterChange(setAccommFilter)(e.target.value)}
            aria-label="Filter by learning accommodation"
            className="hub-input px-3 py-2 text-xs font-semibold"
          >
            <option value="all">Accommodations: All</option>
            <option value="accommodated">Any Accommodation</option>
            <option value="standard">Standard Profile</option>
            {accommodationOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => handleFilterChange(setStatusFilter)(e.target.value)}
            aria-label="Filter by session attendance status"
            className="hub-input px-3 py-2 text-xs font-semibold"
          >
            <option value="all">Session Status: All</option>
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="absent">Absent</option>
            <option value="unmarked">Unmarked</option>
          </select>
        </div>

        {/* Clean Roster Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr
                className="border-b text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <th className="rounded-l-xl px-3.5 py-3">Roll No</th>
                <th className="px-3.5 py-3">Learner &amp; Inclusive Profile</th>
                <th className="px-3.5 py-3">Attendance</th>
                <th className="px-3.5 py-3">Score Avg</th>
                <th className="px-3.5 py-3">Care Status</th>
                <th className="rounded-r-xl px-3.5 py-3 text-right">1-Click Mark</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                    No students match the current filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((student) => (
                  <tr
                    key={student.id}
                    onClick={() => {
                      setDrawerStudent(student)
                      setNoteSentFeedback('')
                    }}
                    className="hub-row-hover cursor-pointer transition"
                  >
                    <td className="font-mono-telemetry px-3.5 py-3 font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                      {student.roll_number}
                    </td>

                    <td className="px-3.5 py-3">
                      <div className="font-bold" style={{ color: 'var(--text-primary)' }}>
                        {student.full_name}
                      </div>
                      {student.accommodations.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {student.accommodations.map((acc) => (
                            <span
                              key={acc}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--accent-soft-bg)',
                                color: 'var(--accent-soft-text)',
                              }}
                            >
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              {acc}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Standard Profile
                        </span>
                      )}
                    </td>

                    <td className="font-mono-telemetry px-3.5 py-3">
                      <div className="font-bold">{student.attendance_rate}%</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                        {student.sessions_attended}/{student.total_sessions} sessions
                      </div>
                    </td>

                    <td className="font-mono-telemetry px-3.5 py-3 font-bold">
                      {student.average_score_pct !== null ? `${student.average_score_pct}%` : '—'}
                    </td>

                    <td className="px-3.5 py-3">
                      <RiskBadge level={student.risk_level} />
                    </td>

                    <td
                      className="px-3.5 py-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div
                        className="flex justify-end gap-1.5"
                        role="group"
                        aria-label={`Mark attendance for ${student.full_name}`}
                      >
                        {STATUS_ACTIONS.map(({ key, label, shortLabel, Icon }) => {
                          const active = student.latest_attendance_status === key
                          let activeBg = 'var(--accent-bg)'
                          let activeColor = 'var(--accent-text)'
                          if (active && key === 'present') {
                            activeBg = 'var(--success-bg)'
                            activeColor = 'var(--success-text)'
                          } else if (active && key === 'late') {
                            activeBg = 'var(--warning-bg)'
                            activeColor = 'var(--warning-text)'
                          } else if (active && key === 'absent') {
                            activeBg = 'var(--danger-bg)'
                            activeColor = 'var(--danger-text)'
                          }

                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={savingAttendance}
                              onClick={() => onMarkSingle(student.id, key)}
                              aria-pressed={active}
                              aria-label={`Mark ${student.full_name} ${label}`}
                              title={label}
                              className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition"
                              style={{
                                backgroundColor: active ? activeBg : 'var(--bg-elevated)',
                                color: active ? activeColor : 'var(--text-secondary)',
                                border: `1px solid ${active ? activeColor : 'var(--border-subtle)'}`,
                              }}
                            >
                              <Icon className="h-3 w-3" aria-hidden="true" />
                              <span className="hidden md:inline">{label}</span>
                              <span className="md:hidden">{shortLabel}</span>
                            </button>
                          )
                        })}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value))
                setPage(1)
              }}
              aria-label="Rows per page"
              className="hub-input px-2.5 py-1 text-xs"
            >
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="hub-elevated p-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
              className="hub-elevated p-1.5 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Student Holistic Slide-Over Drawer */}
      <AnimatePresence>
        {drawerStudent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-xs"
            onClick={() => setDrawerStudent(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-student-name"
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-md flex-col justify-between overflow-y-auto p-7 shadow-2xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                borderLeft: '1px solid var(--border-subtle)',
              }}
            >
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono-telemetry text-xs font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                      Roll {drawerStudent.roll_number}
                    </span>
                    <h3 id="drawer-student-name" className="mt-0.5 text-xl font-extrabold">
                      {drawerStudent.full_name}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {drawerStudent.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerStudent(null)}
                    aria-label="Close student drawer"
                    className="hub-elevated rounded-full p-2"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Attendance Progress */}
                <div className="hub-elevated space-y-2 p-4">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Attendance Progress</span>
                    <span>
                      {drawerStudent.attendance_rate}% ({drawerStudent.sessions_attended}/{drawerStudent.total_sessions})
                    </span>
                  </div>
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-muted)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${drawerStudent.attendance_rate}%`,
                        backgroundColor:
                          drawerStudent.attendance_rate >= 75
                            ? 'var(--success-text)'
                            : 'var(--accent-bg)',
                      }}
                    />
                  </div>
                </div>

                {/* Scores & Care Summary */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="hub-elevated p-4">
                    <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Assessment Avg
                    </p>
                    <p className="mt-1 text-xl font-extrabold">
                      {drawerStudent.average_score_pct !== null
                        ? `${drawerStudent.average_score_pct}%`
                        : 'Pending'}
                    </p>
                  </div>
                  <div className="hub-elevated p-4">
                    <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Care Status
                    </p>
                    <div className="mt-1.5">
                      <RiskBadge level={drawerStudent.risk_level} />
                    </div>
                  </div>
                </div>

                {/* Accommodations & Profile Notes */}
                <div className="space-y-2.5">
                  <p className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                    Inclusive Support Profile
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {drawerStudent.accommodations.length > 0 ? (
                      drawerStudent.accommodations.map((acc) => (
                        <span
                          key={acc}
                          className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
                          style={{
                            backgroundColor: 'var(--accent-soft-bg)',
                            color: 'var(--accent-soft-text)',
                          }}
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {acc}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        Standard learning profile
                      </span>
                    )}
                  </div>
                  {drawerStudent.learning_profile_notes && (
                    <p className="hub-elevated p-3.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {drawerStudent.learning_profile_notes}
                    </p>
                  )}
                </div>

                {/* 1-Click Encouraging Note via University Mail */}
                <form onSubmit={handleSendEncouragingNote} className="hub-elevated space-y-3 p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <Mail className="h-4 w-4" style={{ color: 'var(--accent-soft-text)' }} aria-hidden="true" />
                    <span>Send Encouraging Note (University Mail)</span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    maxLength={800}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    className="hub-input w-full px-3 py-2 text-xs leading-relaxed"
                  />
                  {noteSentFeedback && (
                    <p className="text-xs font-bold" style={{ color: 'var(--success-text)' }}>
                      {noteSentFeedback}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={sendingNote}
                    className="hub-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{sendingNote ? 'Sending...' : 'Send Encouraging Note'}</span>
                  </button>
                </form>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Enroll New Student Modal */}
      <AnimatePresence>
        {showEnrollModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
            onClick={() => setShowEnrollModal(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="enroll-modal-title"
          >
            <motion.form
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleEnrollSubmit}
              className="hub-surface w-full max-w-md space-y-4 p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 id="enroll-modal-title" className="text-base font-extrabold">
                  Enroll New Student
                </h3>
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  aria-label="Close modal"
                  className="hub-elevated rounded-full p-1.5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="enroll-roll" className="mb-1 block text-xs font-bold">
                    Roll Number *
                  </label>
                  <input
                    id="enroll-roll"
                    type="text"
                    required
                    value={enrollForm.roll_number}
                    onChange={(e) => setEnrollForm({ ...enrollForm, roll_number: e.target.value })}
                    placeholder="240301"
                    className="hub-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="enroll-name" className="mb-1 block text-xs font-bold">
                    Full Name *
                  </label>
                  <input
                    id="enroll-name"
                    type="text"
                    required
                    value={enrollForm.full_name}
                    onChange={(e) => setEnrollForm({ ...enrollForm, full_name: e.target.value })}
                    placeholder="Aarav Malhotra"
                    className="hub-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="enroll-email" className="mb-1 block text-xs font-bold">
                    Student Email *
                  </label>
                  <input
                    id="enroll-email"
                    type="email"
                    required
                    value={enrollForm.email}
                    onChange={(e) => setEnrollForm({ ...enrollForm, email: e.target.value })}
                    placeholder="aarav.240301@chitkara.edu.in"
                    className="hub-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="enroll-acc" className="mb-1 block text-xs font-bold">
                    Accommodations (comma-separated, optional)
                  </label>
                  <input
                    id="enroll-acc"
                    type="text"
                    value={enrollForm.accommodations}
                    onChange={(e) => setEnrollForm({ ...enrollForm, accommodations: e.target.value })}
                    placeholder="Dyslexia Support, +25% Extended Time"
                    className="hub-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="enroll-notes" className="mb-1 block text-xs font-bold">
                    Learning Profile Notes
                  </label>
                  <textarea
                    id="enroll-notes"
                    rows={2}
                    value={enrollForm.learning_profile_notes}
                    onChange={(e) =>
                      setEnrollForm({ ...enrollForm, learning_profile_notes: e.target.value })
                    }
                    placeholder="Prefers structured visual outlines..."
                    className="hub-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {enrollError && (
                <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                  {enrollError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="hub-muted px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={enrolling}
                  className="hub-btn-primary px-4 py-2 text-xs font-bold disabled:opacity-60"
                >
                  {enrolling ? 'Enrolling...' : 'Add Student'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
