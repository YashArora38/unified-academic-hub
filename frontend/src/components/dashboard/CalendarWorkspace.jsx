import { useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, FileCheck2, Sparkles } from 'lucide-react'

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
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function buildCalendarCells(year, month) {
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const list = []
  for (let i = 0; i < firstWeekday; i++) list.push(null)
  for (let d = 1; d <= daysInMonth; d++) list.push(d)
  return list
}

export default function CalendarWorkspace({
  courses,
  assessments,
  onNavigateWorkspace,
}) {
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [selectedDay, setSelectedDay] = useState(today.getDate())
  const [filterType, setFilterType] = useState('all')

  const cells = useMemo(() => buildCalendarCells(year, month), [year, month])

  const eventsByDate = useMemo(() => {
    const map = {}
    assessments
      .filter((a) => filterType === 'all' || a.assessment_type === filterType)
      .forEach((a) => {
        if (!map[a.due_date]) map[a.due_date] = []
        map[a.due_date].push(a)
      })
    return map
  }, [assessments, filterType])

  const shiftMonth = (delta) => {
    const next = new Date(year, month + delta, 1)
    setYear(next.getFullYear())
    setMonth(next.getMonth())
    setSelectedDay(1)
  }

  const selectedDateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(
    selectedDay
  ).padStart(2, '0')}`
  const selectedAssessments = eventsByDate[selectedDateKey] || []

  const selectedWeekday = new Date(year, month, selectedDay).getDay()
  const weekdayLectures = courses.filter((course) =>
    course.schedule.split(/\W+/).includes(WEEKDAYS[selectedWeekday])
  )

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Main Monthly Grid */}
      <section className="hub-surface min-w-0 p-3 sm:p-6 lg:col-span-8" aria-labelledby="calendar-planner-heading">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-5 w-5" style={{ color: 'var(--accent-soft-text)' }} aria-hidden="true" />
            <div>
              <h2 id="calendar-planner-heading" className="text-base font-extrabold">
                Academic Schedule &amp; Exam Planner
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Click any date to inspect lecture sessions, quiz deadlines, and inclusive accommodations
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              aria-label="Filter calendar assessments"
              className="hub-input px-3 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Events</option>
              <option value="quiz">Quizzes Only</option>
              <option value="assignment">Assignments Only</option>
              <option value="exam">Exams Only</option>
            </select>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="hub-elevated flex h-8 w-8 items-center justify-center rounded-full"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-[125px] text-center text-xs font-extrabold">
                {MONTH_NAMES[month]} {year}
              </span>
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
        </div>

        <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-1.5">
              {d}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-2">
          {cells.map((day, idx) => {
            if (!day) return <div key={`empty-${idx}`} />
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
            const items = eventsByDate[dateStr] || []
            const isSelected = day === selectedDay
            const isToday = year === today.getFullYear() && month === today.getMonth() && day === today.getDate()

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => setSelectedDay(day)}
                aria-label={`${MONTH_NAMES[month]} ${day}, ${year}${items.length ? `, ${items.length} deadlines` : ''}`}
                aria-current={isToday ? 'date' : undefined}
                aria-pressed={isSelected}
                className="flex h-12 min-w-0 flex-col justify-between overflow-hidden rounded-xl p-1 text-left transition sm:h-20 sm:p-2"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-bg)'
                    : items.length > 0
                    ? 'var(--accent-soft-bg)'
                    : 'var(--bg-elevated)',
                  color: isSelected ? 'var(--accent-text)' : 'var(--text-primary)',
                  border: `1px solid ${
                    isSelected
                      ? 'var(--accent-bg)'
                      : isToday
                      ? 'var(--accent-soft-border)'
                      : 'var(--border-subtle)'
                  }`,
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">{day}</span>
                  {isToday && (
                    <span
                      className="hidden rounded-full px-1.5 py-0.5 text-[9px] font-bold xl:inline"
                      style={{
                        backgroundColor: isSelected ? 'rgba(255,255,255,0.22)' : 'var(--success-bg)',
                        color: isSelected ? '#FFFFFF' : 'var(--success-text)',
                      }}
                    >
                      Today
                    </span>
                  )}
                </div>

                {items.length > 0 && (
                  <div className="w-full space-y-0.5">
                    <span className="text-[10px] font-bold sm:hidden">{items.length}</span>
                    {items.slice(0, 2).map((ev) => (
                      <div
                        key={ev.id}
                        className="hidden truncate rounded px-1.5 py-0.5 text-[10px] font-bold sm:block"
                        style={{
                          backgroundColor: isSelected ? 'rgba(255,255,255,0.2)' : 'var(--bg-surface)',
                          color: isSelected ? '#FFFFFF' : 'var(--accent-soft-text)',
                        }}
                      >
                        {ev.title}
                      </div>
                    ))}
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </section>

      {/* Right Agenda Panel */}
      <aside className="hub-surface space-y-4 p-5 lg:col-span-4" aria-label="Selected Day Agenda">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-soft-text)' }}>
            Selected Date
          </p>
          <h3 className="mt-0.5 text-lg font-extrabold">
            {selectedDay} {MONTH_NAMES[month]} {year}
          </h3>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Assessments &amp; Deadlines ({selectedAssessments.length})
          </p>
          {selectedAssessments.length === 0 ? (
            <p className="hub-elevated p-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
              No assessment deadlines for the current filter on this date.
            </p>
          ) : (
            selectedAssessments.map((a) => (
              <div key={a.id} className="hub-elevated space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-extrabold">{a.title}</span>
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                    style={{
                      backgroundColor: 'var(--accent-soft-bg)',
                      color: 'var(--accent-soft-text)',
                    }}
                  >
                    {a.assessment_type}
                  </span>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Max {a.max_score} pts • +{a.inclusive_options.extra_time_percent}% Extended Time
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateWorkspace(a.assessment_type === 'assignment' ? 'assignments' : 'quizzes', a.id)
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold hover:underline"
                  style={{ color: 'var(--accent-soft-text)' }}
                >
                  <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open in {a.assessment_type === 'assignment' ? 'Assignments' : 'Quiz Inspector'}</span>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Scheduled Lectures ({weekdayLectures.length})
          </p>
          {weekdayLectures.length === 0 ? (
            <p className="hub-elevated p-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
              No lectures scheduled for this day.
            </p>
          ) : (
            weekdayLectures.map((c) => (
              <div key={c.id} className="hub-elevated flex items-center justify-between gap-2 p-3">
                <div>
                  <p className="text-xs font-extrabold">
                    {c.code} — {c.title}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {c.schedule}
                  </p>
                </div>
                <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} aria-hidden="true" />
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  )
}
