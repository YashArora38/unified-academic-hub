import { useState } from 'react'
import { AlertTriangle, HeartHandshake, MessageSquarePlus, Send } from 'lucide-react'

const ACTION_TYPES = [
  '1-on-1 Check-in',
  'Accommodation Review',
  'Peer Study Match',
  'Advisor Escalation',
]

export default function HolisticInterventionPanel({
  students,
  interventions,
  onCreateIntervention,
}) {
  const flaggedStudents = students.filter((s) => s.risk_level !== 'on_track')
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [actionType, setActionType] = useState(ACTION_TYPES[0])
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const activeTargetId =
    selectedStudentId || flaggedStudents[0]?.id || students[0]?.id || ''

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!activeTargetId || !note.trim()) return
    setSubmitting(true)
    setErrorMsg('')
    try {
      await onCreateIntervention({
        student_id: activeTargetId,
        action_type: actionType,
        note: note.trim(),
      })
      setNote('')
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Could not log intervention note.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <aside className="space-y-4" aria-labelledby="holistic-panel-heading">
      <div className="hub-surface p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" style={{ color: 'var(--warning-text)' }} aria-hidden="true" />
            <h2 id="holistic-panel-heading" className="text-xs font-bold uppercase tracking-wider">
              Priority Intervention Queue
            </h2>
          </div>
          <span
            className="font-mono-telemetry rounded-[4px] px-2 py-0.5 text-[10px] font-bold"
            style={{
              backgroundColor: 'var(--warning-bg)',
              color: 'var(--warning-text)',
              border: '1px solid var(--warning-border)',
            }}
          >
            {flaggedStudents.length} FLAGGED
          </span>
        </div>

        {flaggedStudents.length === 0 ? (
          <p className="hub-muted p-3 text-xs font-medium">
            All learners are currently on track.
          </p>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {flaggedStudents.map((st) => {
              const isCritical = st.risk_level === 'critical'
              return (
                <li
                  key={st.id}
                  className="rounded-[6px] p-2.5"
                  style={{
                    backgroundColor: isCritical ? 'var(--danger-bg)' : 'var(--warning-bg)',
                    border: `1px solid ${
                      isCritical ? 'var(--danger-border)' : 'var(--warning-border)'
                    }`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      <span className="font-mono-telemetry mr-1.5" style={{ color: 'var(--cyan-text)' }}>
                        {st.roll_number}
                      </span>
                      {st.full_name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedStudentId(st.id)}
                      className="rounded px-2 py-0.5 text-[11px] font-bold underline"
                    >
                      Intervene
                    </button>
                  </div>
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-primary)' }}>
                    {st.risk_reasons.join(' • ')}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="hub-surface p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4" style={{ color: 'var(--cyan-text)' }} aria-hidden="true" />
          <h3 className="text-xs font-bold uppercase tracking-wider">Log Support Intervention</h3>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              className="mb-1 block text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
              htmlFor="intervention-student"
            >
              Student
            </label>
            <select
              id="intervention-student"
              value={activeTargetId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="hub-input w-full px-2.5 py-1.5 text-xs font-semibold"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.roll_number} — {st.full_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
              htmlFor="intervention-type"
            >
              Action Protocol
            </label>
            <select
              id="intervention-type"
              value={actionType}
              onChange={(e) => setActionType(e.target.value)}
              className="hub-input w-full px-2.5 py-1.5 text-xs font-semibold"
            >
              {ACTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
              htmlFor="intervention-note"
            >
              Action Note
            </label>
            <textarea
              id="intervention-note"
              rows={2}
              required
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Document support action or accommodation review..."
              className="hub-input w-full px-3 py-2 text-xs"
            />
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !activeTargetId}
            className="hub-btn-primary flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{submitting ? 'Logging...' : 'Commit Intervention Log'}</span>
          </button>
        </form>

        {interventions.length > 0 && (
          <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <h4
              className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
              Recent Support Logs
            </h4>
            <ul className="space-y-2">
              {interventions.slice(0, 4).map((item) => (
                <li key={item.id} className="hub-muted p-2.5 text-xs">
                  <div className="font-bold">
                    {item.student_name} • {item.action_type}
                  </div>
                  <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {item.note}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  )
}
