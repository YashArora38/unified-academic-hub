import { useMemo, useState } from 'react'
import { localDateKey } from '../../localDate'
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Users,
} from 'lucide-react'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function buildCalendarGrid(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1).getDay()
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)
  return cells
}

export default function ExecutiveCockpit({
  courses,
  selectedCourseId,
  overview,
  assessments,
  sessionDate,
  onChangeSessionDate,
  onMarkAllPresent,
  savingAttendance,
  onOpenRoster,
  onOpenSupportRoster,
}) {
  const students = overview?.students || []
  const activeCourse = overview?.course || courses.find((c) => c.id === selectedCourseId) || null

  // Keep the selector's dates stable while a teacher pages through them.
  const [sessionEnd] = useState(() => sessionDate || localDateKey())
  const sessionDays = useMemo(() => {
    const base = new Date(`${sessionEnd}T00:00:00`)
    return [4, 3, 2, 1, 0].map((offset, idx) => {
      const d = new Date(base)
      d.setDate(base.getDate() - offset * 2)
      return {
        step: idx + 1,
        dateStr: localDateKey(d),
        label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      }
    })
  }, [sessionEnd])

  const stepIndex = sessionDays.findIndex((s) => s.dateStr === sessionDate)

  const handleSelectStep = (idx) => {
    if (sessionDays[idx]) {
      onChangeSessionDate(sessionDays[idx].dateStr)
    }
  }

  // Card 2: Class Pulse & Inclusive Care Stats
  const evaluatedAssignmentsCount = useMemo(() => {
    return assessments
      .filter((a) => a.assessment_type === 'assignment')
      .reduce(
        (sum, a) => sum + a.submissions.filter((sub) => sub.status === 'evaluated').length,
        0
      )
  }, [assessments])

  const riskCounts = useMemo(() => {
    let onTrack = 0
    let watch = 0
    let critical = 0
    let scoreSum = 0
    let scoreCount = 0
    students.forEach((s) => {
      if (s.risk_level === 'critical') critical += 1
      else if (s.risk_level === 'watch') watch += 1
      else onTrack += 1
      if (s.average_score_pct !== null && s.average_score_pct !== undefined) {
        scoreSum += Number(s.average_score_pct)
        scoreCount += 1
      }
    })
    return {
      onTrack,
      watch,
      critical,
      avgScore: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : 0,
    }
  }, [students])

  const needingSupportCount = riskCounts.watch + riskCounts.critical

  // Card 3: Calm Monthly Calendar (defaults to today's actual date)
  const todayObj = useMemo(() => new Date(), [])
  const [calYear, setCalYear] = useState(() => todayObj.getFullYear())
  const [calMonth, setCalMonth] = useState(() => todayObj.getMonth())
  const [selectedCalDay, setSelectedCalDay] = useState(() => todayObj.getDate())

  const calCells = useMemo(() => buildCalendarGrid(calYear, calMonth), [calYear, calMonth])

  const assessmentDatesMap = useMemo(() => {
    const map = {}
    assessments.forEach((a) => {
      if (!map[a.due_date]) map[a.due_date] = []
      map[a.due_date].push(a)
    })
    return map
  }, [assessments])

  const shiftMonth = (delta) => {
    const next = new Date(calYear, calMonth + delta, 1)
    setCalYear(next.getFullYear())
    setCalMonth(next.getMonth())
    setSelectedCalDay(1)
  }

  const selectedDateKey = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(
    selectedCalDay
  ).padStart(2, '0')}`
  const selectedDayEvents = assessmentDatesMap[selectedDateKey] || []

  return (
    <div className="grid grid-cols-1 gap-7 lg:grid-cols-3">
      {/* CARD 1: Today's Session & Quick Attendance */}
      <section className="hub-surface flex flex-col justify-between p-7 sm:p-8" aria-labelledby="card1-heading">
        <div>
          <span
            className="inline-block rounded-full px-3 py-1 text-[11px] font-bold"
            style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
          >
            Today&apos;s Session
          </span>

          <h2 id="card1-heading" className="mt-4 text-lg font-extrabold tracking-tight">
            {activeCourse ? `${activeCourse.code} — ${activeCourse.title}` : 'Active Session'}
          </h2>

          {activeCourse && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{activeCourse.schedule}</span>
            </p>
          )}

          {/* Session Stepper Pills (1–5) */}
          <div className="mt-7">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              <span>Session</span>
              <span>{sessionDays[stepIndex]?.label || sessionDate}</span>
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectStep(stepIndex === -1 ? sessionDays.length - 1 : Math.max(0, stepIndex - 1))}
                disabled={stepIndex === 0}
                aria-label="Previous session"
                className="hub-elevated flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              {sessionDays.map((item, idx) => {
                const active = idx === stepIndex
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => handleSelectStep(idx)}
                    aria-pressed={active}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition"
                    style={{
                      backgroundColor: active ? 'var(--accent-bg)' : 'var(--bg-elevated)',
                      color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                      border: `1px solid ${active ? 'var(--accent-bg)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    {item.step}
                  </button>
                )
              })}

              <button
                type="button"
                onClick={() => handleSelectStep(Math.min(sessionDays.length - 1, stepIndex + 1))}
                disabled={stepIndex === sessionDays.length - 1}
                aria-label="Next session"
                className="hub-elevated flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-8 space-y-2.5">
          <button
            type="button"
            disabled={savingAttendance || students.length === 0}
            onClick={() => onMarkAllPresent(students.map((s) => s.id))}
            className="hub-btn-primary flex w-full items-center justify-center gap-2 py-3 text-xs font-bold disabled:opacity-60"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {savingAttendance
                ? 'Saving Attendance...'
                : `Mark All ${students.length} Present`}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenRoster}
            className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-xs font-bold transition hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent-soft-bg)',
              color: 'var(--accent-soft-text)',
            }}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Open Student Roster</span>
          </button>
        </div>
      </section>

      {/* CARD 2: Class Pulse & Inclusive Care */}
      <section className="hub-surface flex flex-col justify-between p-7 sm:p-8" aria-labelledby="card2-heading">
        <div>
          <span
            className="inline-block rounded-full px-3 py-1 text-[11px] font-bold"
            style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)' }}
          >
            Class Pulse
          </span>

          <h2 id="card2-heading" className="mt-4 text-lg font-extrabold tracking-tight">
            Class Pulse &amp; Inclusive Care
          </h2>

          <div className="mt-6 space-y-3.5">
            <div className="hub-elevated flex items-center justify-between px-5 py-4">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Attendance Average
              </span>
              <span className="text-2xl font-extrabold tracking-tight">
                {overview?.stats?.avg_attendance_pct ?? 0}%
              </span>
            </div>

            <div className="hub-elevated flex items-center justify-between px-5 py-4">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Assignments Evaluated
              </span>
              <span className="text-2xl font-extrabold tracking-tight">
                {evaluatedAssignmentsCount}
              </span>
            </div>

            <div className="hub-elevated flex items-center justify-between px-5 py-4">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Inclusive Support Learners
              </span>
              <span className="text-2xl font-extrabold tracking-tight" style={{ color: 'var(--accent-soft-text)' }}>
                {overview?.stats?.accommodated_students ?? 0}
              </span>
            </div>

            {students.length > 0 && (
              <div className="hub-elevated space-y-2 px-5 py-3.5">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span style={{ color: 'var(--text-secondary)' }}>Cohort Risk &amp; Score Avg</span>
                  <span>{riskCounts.avgScore}% Avg Score</span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-muted)' }}>
                  <div
                    style={{
                      width: `${(riskCounts.onTrack / students.length) * 100}%`,
                      backgroundColor: 'var(--success-text)',
                    }}
                    title={`On Track: ${riskCounts.onTrack}`}
                  />
                  <div
                    style={{
                      width: `${(riskCounts.watch / students.length) * 100}%`,
                      backgroundColor: 'var(--warning-text)',
                    }}
                    title={`Check-in: ${riskCounts.watch}`}
                  />
                  <div
                    style={{
                      width: `${(riskCounts.critical / students.length) * 100}%`,
                      backgroundColor: 'var(--danger-text)',
                    }}
                    title={`Priority Care: ${riskCounts.critical}`}
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-1 text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  <span>On Track: {riskCounts.onTrack}</span>
                  <span>Watch: {riskCounts.watch}</span>
                  <span>Priority: {riskCounts.critical}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-7 pt-2">
          <button
            type="button"
            onClick={onOpenSupportRoster}
            className="inline-flex items-center gap-1.5 text-xs font-bold transition hover:underline"
            style={{ color: 'var(--accent-soft-text)' }}
          >
            <span>
              View Students Needing Support ({needingSupportCount})
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* CARD 3: Calm Monthly Calendar */}
      <section className="hub-surface flex flex-col justify-between p-7 sm:p-8" aria-labelledby="card3-heading">
        <div>
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4" style={{ color: 'var(--accent-soft-text)' }} aria-hidden="true" />
              <h2 id="card3-heading" className="text-base font-extrabold tracking-tight">
                {MONTH_NAMES[calMonth]} {calYear}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="hub-elevated flex h-8 w-8 items-center justify-center rounded-full"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="hub-elevated flex h-8 w-8 items-center justify-center rounded-full"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold"
            style={{ color: 'var(--text-secondary)' }}
          >
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1.5 text-center">
            {calCells.map((day, idx) => {
              if (!day) return <div key={`empty-${idx}`} className="h-9" />
              const dateKey = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(
                day
              ).padStart(2, '0')}`
              const hasEvent = Boolean(assessmentDatesMap[dateKey]?.length)
              const isSelected = day === selectedCalDay
              const isToday =
                calYear === todayObj.getFullYear() &&
                calMonth === todayObj.getMonth() &&
                day === todayObj.getDate()

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => setSelectedCalDay(day)}
                  className="relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--accent-bg)'
                      : hasEvent
                      ? 'var(--accent-soft-bg)'
                      : isToday
                      ? 'var(--bg-muted)'
                      : 'transparent',
                    color: isSelected
                      ? 'var(--accent-text)'
                      : hasEvent
                      ? 'var(--accent-soft-text)'
                      : 'var(--text-primary)',
                  }}
                >
                  {day}
                </button>
              )
            })}
          </div>
        </div>

        <p
          className="mt-6 truncate border-t pt-4 text-xs font-medium"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          {selectedDayEvents.length > 0
            ? `${selectedCalDay} ${MONTH_NAMES[calMonth].slice(0, 3)}: ${selectedDayEvents[0].title}`
            : `${selectedCalDay} ${MONTH_NAMES[calMonth].slice(0, 3)}: ${
                activeCourse?.schedule || 'Regular session schedule'
              }`}
        </p>
      </section>
    </div>
  )
}
