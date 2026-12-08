import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCheck,
  Mail,
  Megaphone,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react'
import apiClient from '../../api/client'
import AiPreparingOverlay from '../common/AiPreparingOverlay'

const TEMPLATES = [
  {
    label: 'Quiz Published Alert',
    subject: 'New Inclusive Quiz Published',
    body: 'A new diagnostic quiz is now live in the Unified Academic Hub. Extended-time and dyslexia-friendly formatting options are enabled automatically.',
  },
  {
    label: 'Low Attendance Warning',
    subject: 'Attendance Check-in & Support Plan',
    body: 'Our holistic tracker flagged recent lecture absences. Please drop by office hours or reply here so we can support your coursework schedule.',
  },
  {
    label: 'Office Hours Invite',
    subject: 'Faculty Office Hours • 1-on-1 Mentoring',
    body: 'Open office hours are scheduled tomorrow from 4:00 PM to 5:30 PM. Reply in chat if you prefer a dedicated slot or accessible study material.',
  },
]

const AI_MAIL_STEPS = [
  'Analyzing selected cohort & audience context...',
  'Drafting empathetic, clear university communication...',
  'Checking inclusive plain-language readability...',
  'Sanitizing message & subject via nh3...',
]

function formatTime(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('en-IN', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  } catch {
    return iso
  }
}

export default function CommsMailWorkspace({ courseId, onNotify, onAiBusyChange }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedTarget, setSelectedTarget] = useState('all_batch')
  const [subject, setSubject] = useState('Course Announcement')
  const [body, setBody] = useState('')
  const [syncUniMail, setSyncUniMail] = useState(true)
  const [sending, setSending] = useState(false)
  const [aiDrafting, setAiDrafting] = useState(false)
  const [broadcastPulse, setBroadcastPulse] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const loadThreads = useCallback(async () => {
    if (!courseId) return
    setLoading(true)
    try {
      const res = await apiClient.get('/comms/threads', { params: { course_id: courseId } })
      setData(res.data)
    } finally {
      setLoading(false)
    }
  }, [courseId])

  useEffect(() => {
    loadThreads()
  }, [loadThreads])

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return (data?.student_threads || []).filter(
      (th) =>
        !q ||
        th.full_name.toLowerCase().includes(q) ||
        th.roll_number.toLowerCase().includes(q) ||
        th.email.toLowerCase().includes(q)
    )
  }, [data, searchQuery])

  const isBroadcastMode =
    selectedTarget === 'all_batch' || selectedTarget === 'attendance_defaulters'

  const activeStudentThread = !isBroadcastMode
    ? (data?.student_threads || []).find((t) => t.student_id === selectedTarget) || null
    : null

  const activeMessages = useMemo(() => {
    if (!data) return []
    if (selectedTarget === 'all_batch') {
      return data.batch_messages.filter((m) => m.thread_type === 'batch')
    }
    if (selectedTarget === 'attendance_defaulters') {
      return data.batch_messages.filter((m) => m.thread_type === 'defaulters')
    }
    return activeStudentThread?.messages || []
  }, [data, selectedTarget, activeStudentThread])

  const handleAiDraft = async () => {
    if (!courseId) return
    setAiDrafting(true)
    if (onAiBusyChange) onAiBusyChange(true)
    setErrorMsg('')
    try {
      const audience = isBroadcastMode ? selectedTarget : 'direct_student'
      const hint =
        body.trim() ||
        subject.trim() ||
        (selectedTarget === 'attendance_defaulters'
          ? 'Supportive attendance check-in and upcoming quiz accommodations'
          : 'Weekly inclusive learning update and assignment milestone reminder')
      const { data: drafted } = await apiClient.post('/ai/draft-announcement', {
        course_id: courseId,
        audience,
        topic_hint: hint,
      })
      setSubject(drafted.subject)
      setBody(drafted.body)
      if (onNotify) onNotify(`AI drafted message via ${drafted.engine}.`)
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Could not draft message with AI.')
    } finally {
      setAiDrafting(false)
      if (onAiBusyChange) onAiBusyChange(false)
    }
  }

  const handleSend = async (e) => {
    e.preventDefault()
    if (!courseId || !body.trim()) return
    setSending(true)
    setErrorMsg('')
    try {
      if (isBroadcastMode) {
        const res = await apiClient.post('/comms/broadcast', {
          course_id: courseId,
          audience: selectedTarget,
          subject: subject.trim() || 'Course Broadcast',
          body: body.trim(),
          send_email: syncUniMail,
        })
        const receiptMsg = `Broadcast recorded for ${res.data.recipient_count} students${
          syncUniMail ? ' • Copied to demo outbox' : ''
        }`
        setBroadcastPulse(receiptMsg)
        window.setTimeout(() => setBroadcastPulse(''), 4000)
        if (onNotify) onNotify(receiptMsg)
      } else if (activeStudentThread) {
        await apiClient.post('/comms/message', {
          course_id: courseId,
          student_id: activeStudentThread.student_id,
          subject: subject.trim() || 'Faculty Direct Message',
          body: body.trim(),
          send_email: syncUniMail,
        })
        const dmReceipt = `Message recorded for ${activeStudentThread.full_name}${
          syncUniMail ? ' • Copied to demo outbox' : ''
        }`
        setBroadcastPulse(dmReceipt)
        window.setTimeout(() => setBroadcastPulse(''), 3500)
        if (onNotify) onNotify(dmReceipt)
      }
      setBody('')
      await loadThreads()
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail ||
          'Message blocked by sanitizer—ensure plain text with no HTML/script tags.'
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* LEFT PANE: Batch Channels + Searchable 50 Students */}
      <aside className="hub-surface flex flex-col p-4 xl:col-span-3" aria-label="Message Channels and Student List">
        <div className="mb-3 space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Broadcast Channels
          </p>

          <button
            type="button"
            onClick={() => setSelectedTarget('all_batch')}
            className="flex w-full items-center justify-between rounded-2xl p-3 text-left text-xs font-bold transition"
            style={{
              backgroundColor:
                selectedTarget === 'all_batch' ? 'var(--accent-soft-bg)' : 'var(--bg-elevated)',
              color:
                selectedTarget === 'all_batch' ? 'var(--accent-soft-text)' : 'var(--text-primary)',
              border: `1px solid ${
                selectedTarget === 'all_batch'
                  ? 'var(--accent-soft-border)'
                  : 'var(--border-subtle)'
              }`,
            }}
          >
            <span className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Entire Batch ({data?.total_students ?? 0} Students)</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedTarget('attendance_defaulters')}
            className="flex w-full items-center justify-between rounded-2xl p-3 text-left text-xs font-bold transition"
            style={{
              backgroundColor:
                selectedTarget === 'attendance_defaulters'
                  ? 'var(--warning-bg)'
                  : 'var(--bg-elevated)',
              color:
                selectedTarget === 'attendance_defaulters'
                  ? 'var(--warning-text)'
                  : 'var(--text-primary)',
              border: `1px solid ${
                selectedTarget === 'attendance_defaulters'
                  ? 'var(--warning-border)'
                  : 'var(--border-subtle)'
              }`,
            }}
          >
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Attendance Defaulters (&lt;75%)</span>
            </span>
            <span className="rounded-full px-2 py-0.5 text-[10px] font-extrabold">
              {data?.defaulter_count ?? 0}
            </span>
          </button>
        </div>

        <div className="relative mb-2.5">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search students..."
            aria-label="Search student chat threads"
            className="hub-input w-full py-1.5 pl-8 pr-2.5 text-xs"
          />
        </div>

        <div className="max-h-[460px] flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {filteredThreads.map((th) => {
            const active = selectedTarget === th.student_id
            return (
              <motion.button
                whileTap={{ scale: 0.99 }}
                key={th.student_id}
                type="button"
                onClick={() => setSelectedTarget(th.student_id)}
                className="w-full rounded-2xl p-2.5 text-left transition"
                style={{
                  backgroundColor: active ? 'var(--accent-soft-bg)' : 'var(--bg-elevated)',
                  border: `1px solid ${
                    active ? 'var(--accent-soft-border)' : 'var(--border-subtle)'
                  }`,
                }}
              >
                <div className="flex items-center justify-between gap-1 text-xs font-bold">
                  <span className="truncate">
                    {th.roll_number} • {th.full_name}
                  </span>
                  <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                    {th.attendance_rate}%
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {th.last_message_preview}
                </p>
              </motion.button>
            )
          })}
        </div>
      </aside>

      {/* CENTER PANE: Animated Thread Stream & AI-Assisted Composer */}
      <section className="hub-surface flex flex-col justify-between p-5 xl:col-span-5" aria-label="Active Conversation">
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedTarget}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          >
            <div
              className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold">
                    {selectedTarget === 'all_batch'
                      ? `${data?.course_code || ''} Entire Batch (${data?.total_students ?? 0} Students)`
                      : selectedTarget === 'attendance_defaulters'
                      ? `${data?.course_code || ''} Attendance Defaulters (<75%)`
                      : `${activeStudentThread?.full_name || ''} (${activeStudentThread?.roll_number || ''})`}
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {activeStudentThread
                      ? `${activeStudentThread.email} • ${
                          activeStudentThread.accommodations.join(', ') || 'Standard Profile'
                        }`
                      : 'Course broadcast history'}
                  </p>
                </div>
              </div>
            </div>

            {/* Broadcast Confirmation Pulse */}
            <AnimatePresence>
              {broadcastPulse && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  className="mb-3 flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--success-bg)',
                    border: '1px solid var(--success-border)',
                    color: 'var(--success-text)',
                  }}
                >
                  <CheckCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{broadcastPulse}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Messages Stream */}
            <div className="mb-4 max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
              {loading && !data ? (
                <p className="py-8 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Loading conversations...
                </p>
              ) : activeMessages.length === 0 ? (
                <p className="hub-elevated p-4 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                  No messages in this thread yet. Compose below to send a message or University Mail.
                </p>
              ) : (
                activeMessages.map((msg) => {
                  const isTeacher = msg.sender_role === 'teacher'
                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className={`rounded-2xl p-3.5 text-xs ${isTeacher ? 'ml-6' : 'mr-6'}`}
                      style={{
                        backgroundColor: isTeacher ? 'var(--accent-soft-bg)' : 'var(--bg-elevated)',
                        border: `1px solid ${
                          isTeacher ? 'var(--accent-soft-border)' : 'var(--border-subtle)'
                        }`,
                      }}
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold">
                          {msg.sender_name}
                          {msg.subject ? ` • ${msg.subject}` : ''}
                        </span>
                        <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                          {formatTime(msg.created_at)}
                        </span>
                      </div>
                      <p className="leading-relaxed">{msg.body}</p>
                      <div className="mt-1.5 flex items-center gap-2 text-[10px] font-bold">
                        <span className="inline-flex items-center gap-1" style={{ color: 'var(--success-text)' }}>
                          <CheckCheck className="h-3 w-3" aria-hidden="true" />
                          {msg.email_synced ? 'In demo outbox' : 'Recorded'}
                        </span>
                        {msg.email_synced && (
                          <span
                            className="rounded-full px-2 py-0.5"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--accent-soft-text)',
                            }}
                          >
                            Copied to demo outbox
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )
                })
              )}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Message / Broadcast Composer + AI Draft Helper */}
        <AnimatePresence mode="wait">
          {aiDrafting ? (
            <AiPreparingOverlay
              key="ai-mail-overlay"
              compact
              title="AI Drafting University Communication"
              subtitle="Personalizing tone & checking inclusive readability"
              steps={AI_MAIL_STEPS}
            />
          ) : (
            <motion.form
              key="mail-composer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              onSubmit={handleSend}
              className="hub-elevated space-y-3 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  maxLength={120}
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject line..."
                  aria-label="Message subject"
                  className="hub-input flex-1 px-3 py-1.5 text-xs font-semibold"
                />
                <button
                  type="button"
                  onClick={handleAiDraft}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--accent-soft-bg)',
                    color: 'var(--accent-soft-text)',
                    border: '1px solid var(--accent-soft-border)',
                  }}
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Draft Mail</span>
                </button>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  role="switch"
                  aria-checked={syncUniMail}
                  onClick={() => setSyncUniMail((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition"
                  style={{
                    backgroundColor: syncUniMail ? 'var(--accent-bg)' : 'var(--bg-surface)',
                    color: syncUniMail ? 'var(--accent-text)' : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Mail className="h-3 w-3" aria-hidden="true" />
                  <span>Copy to demo mail outbox</span>
                </button>
              </div>

              <textarea
                rows={3}
                required
                maxLength={1500}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  isBroadcastMode
                    ? 'Write batch-wide announcement (or click AI Draft Mail)...'
                    : 'Write direct message to student (or click AI Draft Mail)...'
                }
                className="hub-input w-full px-3 py-2 text-xs"
              />

              {errorMsg && (
                <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                  {errorMsg}
                </p>
              )}

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={sending}
                className="hub-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {sending
                    ? 'Dispatching...'
                    : selectedTarget === 'all_batch'
                    ? `Broadcast to Whole Batch (${data?.total_students ?? 0})`
                    : selectedTarget === 'attendance_defaulters'
                    ? `Broadcast to Defaulters (${data?.defaulter_count || 0})`
                    : 'Send Message'}
                </span>
              </motion.button>
            </motion.form>
          )}
        </AnimatePresence>
      </section>

      {/* RIGHT PANE: Connected University Mail Outbox & Smart Templates */}
      <aside className="hub-surface space-y-5 p-4 xl:col-span-4" aria-label="University Mail Outbox and Templates">
        <div
          className="rounded-2xl p-4"
          style={{
            backgroundColor: 'var(--success-bg)',
            border: '1px solid var(--success-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4" style={{ color: 'var(--success-text)' }} aria-hidden="true" />
              <span className="text-xs font-extrabold" style={{ color: 'var(--success-text)' }}>
                University Mail Demo
              </span>
            </div>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              Outbox only
            </span>
          </div>
          <p className="mt-1.5 text-xs font-bold">{data?.university_email}</p>
        </div>

        {/* 1-Click Templates */}
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent-soft-text)' }} aria-hidden="true" />
            Quick 1-Click Templates
          </p>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  setSubject(tpl.subject)
                  setBody(tpl.body)
                }}
                className="rounded-full px-3 py-1.5 text-[11px] font-bold transition hover:opacity-85"
                style={{
                  backgroundColor: 'var(--accent-soft-bg)',
                  color: 'var(--accent-soft-text)',
                  border: '1px solid var(--accent-soft-border)',
                }}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        {/* Outbox Delivery Telemetry */}
        <div className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <p className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            University Mail Outbox ({data?.outbox?.length || 0})
          </p>
          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {(data?.outbox || []).map((item) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="hub-elevated space-y-1 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold">{item.subject}</span>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      backgroundColor: 'var(--success-bg)',
                      color: 'var(--success-text)',
                    }}
                  >
                    Recorded in demo outbox
                  </span>
                </div>
                <p className="text-[11px] font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
                  To: {item.recipient_summary}
                </p>
                <p className="line-clamp-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {item.body_preview}
                </p>
                <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {formatTime(item.created_at)}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  )
}
