import { useLayoutEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  Code2,
  FileCheck2,
  FileCode2,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react'
import apiClient from '../../api/client'
import AiPreparingOverlay from '../common/AiPreparingOverlay'

function formatTimestamp(iso) {
  if (!iso) return 'Not submitted'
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

export default function AssignmentReviewPortal({
  assessments, initialAssessmentId = '', onEvaluate, onRecordSubmission, onAiBusyChange,
}) {
  const assignments = useMemo(
    () => assessments.filter((a) => a.assessment_type === 'assignment'),
    [assessments]
  )

  const [selectedAssignmentId, setSelectedAssignmentId] = useState(initialAssessmentId)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [submissionText, setSubmissionText] = useState('')

  const [archScore, setArchScore] = useState(0)
  const [secScore, setSecScore] = useState(0)
  const [qualScore, setQualScore] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiInsights, setAiInsights] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')

  const activeAssignment =
    assignments.find((a) => a.id === selectedAssignmentId) || assignments[0] || null

  const filteredSubmissions = useMemo(() => {
    if (!activeAssignment) return []
    const q = searchQuery.trim().toLowerCase()
    return activeAssignment.submissions.filter((sub) => {
      if (statusFilter !== 'all' && sub.status !== statusFilter) return false
      if (
        q &&
        !sub.student_name.toLowerCase().includes(q) &&
        !sub.roll_number.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [activeAssignment, statusFilter, searchQuery])

  const selectedRow =
    filteredSubmissions.find((s) => s.student_id === selectedStudentId) ||
    filteredSubmissions[0] ||
    null

  const maxScore = activeAssignment?.max_score || 50
  const maxArch = Number((maxScore * 0.4).toFixed(2))
  const maxSec = Number((maxScore * 0.3).toFixed(2))
  const maxQual = Number((maxScore - maxArch - maxSec).toFixed(2))

  useLayoutEffect(() => {
    const rubric = selectedRow?.rubric_scores || {}
    setArchScore(rubric.architecture ?? 0)
    setSecScore(rubric.security ?? 0)
    setQualScore(rubric.code_quality ?? 0)
    setFeedback(selectedRow?.feedback || '')
    setSubmissionText('')
    setAiInsights(null)
    setErrorMsg('')
  }, [selectedRow])

  const detailSubmission = selectedRow

  const computedTotal = Number(
    (Number(archScore || 0) + Number(secScore || 0) + Number(qualScore || 0)).toFixed(2)
  )

  const handleAiAutoEvaluate = async () => {
    if (!activeAssignment || !selectedRow) return
    setAiLoading(true)
    if (onAiBusyChange) onAiBusyChange(true)
    setErrorMsg('')
    try {
      const { data } = await apiClient.post(
        `/assessments/${activeAssignment.id}/ai-evaluate`,
        { student_id: selectedRow.student_id }
      )
      setArchScore(data.rubric_scores.architecture ?? archScore)
      setSecScore(data.rubric_scores.security ?? secScore)
      setQualScore(data.rubric_scores.code_quality ?? qualScore)
      setFeedback(data.suggested_feedback || '')
      setAiInsights(data)
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI Co-Pilot unavailable right now.')
    } finally {
      setAiLoading(false)
      if (onAiBusyChange) onAiBusyChange(false)
    }
  }

  const handleCommitEvaluation = async (e) => {
    e.preventDefault()
    if (!activeAssignment || !selectedRow) return
    if (computedTotal < 0 || computedTotal > maxScore) {
      setErrorMsg(`Rubric total (${computedTotal}) cannot exceed ${maxScore}.`)
      return
    }
    setSaving(true)
    setErrorMsg('')
    try {
      await onEvaluate(activeAssignment.id, selectedRow.student_id, computedTotal, feedback.trim(), {
        architecture: Number(archScore),
        security: Number(secScore),
        code_quality: Number(qualScore),
      })
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to save rubric evaluation.')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordSubmission = async (e) => {
    e.preventDefault()
    if (!activeAssignment || !selectedRow || !submissionText.trim()) return
    setSaving(true)
    setErrorMsg('')
    try {
      await onRecordSubmission(activeAssignment.id, selectedRow.student_id, submissionText.trim())
    } catch (err) {
      setErrorMsg(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Failed to record submission.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Assignment Selector Bar */}
      <div className="hub-surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
          <FileCode2 className="h-4 w-4" style={{ color: 'var(--cyan-text)' }} aria-hidden="true" />
          <label className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Assignment:
          </label>
          {assignments.length > 0 ? (
            <select
              value={activeAssignment?.id || ''}
              onChange={(e) => {
                setSelectedAssignmentId(e.target.value)
                setSelectedStudentId('')
              }}
              aria-label="Select assignment"
              className="hub-input min-w-0 max-w-full px-3 py-1.5 text-xs font-bold"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.max_score} pts • Due {a.due_date})
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              No assignments published for this course.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {['all', 'submitted', 'evaluated', 'pending'].map((st) => {
            const labels = {
              all: 'All',
              submitted: 'Needs Review',
              evaluated: 'Evaluated',
              pending: 'Missing',
            }
            const active = statusFilter === st
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className="rounded-[4px] px-2.5 py-1 text-[11px] font-bold transition"
                style={{
                  backgroundColor: active ? 'var(--accent-bg)' : 'var(--bg-muted)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {labels[st]}
              </button>
            )
          })}
        </div>
      </div>

      {!activeAssignment ? (
        <div className="hub-surface p-8 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          Publish an assignment to review student submissions.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Pane: 50 Students Submission Queue */}
          <div className="hub-surface flex flex-col p-3 lg:col-span-5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search submissions..."
                  aria-label="Search submissions"
                  className="hub-input w-full py-1.5 pl-8 pr-2.5 text-xs"
                />
              </div>
              <span className="font-mono-telemetry text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {filteredSubmissions.length} items
              </span>
            </div>

            <div className="max-h-[680px] space-y-1.5 overflow-y-auto pr-1">
              {filteredSubmissions.map((sub) => {
                const isSelected = selectedRow?.student_id === sub.student_id
                const statusBadge = {
                  evaluated: {
                    label: `EVALUATED • ${sub.score}/${activeAssignment.max_score}`,
                    bg: 'var(--success-bg)',
                    text: 'var(--success-text)',
                    border: 'var(--success-border)',
                  },
                  submitted: {
                    label: 'NEEDS REVIEW',
                    bg: 'var(--warning-bg)',
                    text: 'var(--warning-text)',
                    border: 'var(--warning-border)',
                  },
                  pending: {
                    label: 'MISSING',
                    bg: 'var(--danger-bg)',
                    text: 'var(--danger-text)',
                    border: 'var(--danger-border)',
                  },
                }[sub.status]

                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedStudentId(sub.student_id)}
                    className="w-full rounded-2xl p-3 text-left transition"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent-soft-bg)' : 'var(--bg-elevated)',
                      border: `1px solid ${
                        isSelected ? 'var(--accent-soft-border)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        <span className="font-mono-telemetry mr-1.5" style={{ color: 'var(--cyan-text)' }}>
                          {sub.roll_number}
                        </span>
                        {sub.student_name}
                      </span>
                      <span
                        className="font-mono-telemetry rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: statusBadge.bg,
                          color: statusBadge.text,
                          border: `1px solid ${statusBadge.border}`,
                        }}
                      >
                        {statusBadge.label}
                      </span>
                    </div>

                    <div
                      className="font-mono-telemetry mt-1.5 flex items-center justify-between text-[10px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>{formatTimestamp(sub.submitted_at)}</span>
                      <span>
                        {sub.similarity_score !== null && sub.similarity_score !== undefined
                          ? `Demo similarity: ${sub.similarity_score}%`
                          : 'No artifact'}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Right Pane: Submission Artifact & Multi-Criteria Rubric Grader */}
          <div className="hub-surface space-y-4 p-4 sm:p-5 lg:col-span-7">
            {!detailSubmission ? (
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Select a submission from the left queue to inspect deliverables and grade.
              </p>
            ) : (
              <>
                <div
                  className="flex flex-wrap items-start justify-between gap-3 border-b pb-3"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-telemetry text-xs font-bold" style={{ color: 'var(--cyan-text)' }}>
                        {detailSubmission.roll_number}
                      </span>
                      <h3 className="text-base font-bold">{detailSubmission.student_name}</h3>
                    </div>
                    <p className="font-mono-telemetry mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Submitted: {formatTimestamp(detailSubmission.submitted_at)}
                    </p>
                    {detailSubmission.accommodations?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {detailSubmission.accommodations.map((acc) => (
                          <span
                            key={acc}
                            className="inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-[10px] font-semibold"
                            style={{
                              backgroundColor: 'var(--accent-soft-bg)',
                              color: 'var(--accent-soft-text)',
                              border: '1px solid var(--accent-soft-border)',
                            }}
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            {acc}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {detailSubmission.similarity_score !== null &&
                    detailSubmission.similarity_score !== undefined && (
                      <div
                        className="rounded-[6px] px-3 py-1.5 text-right"
                        style={{
                          backgroundColor:
                            detailSubmission.similarity_score > 16
                              ? 'var(--warning-bg)'
                              : 'var(--success-bg)',
                          border: `1px solid ${
                            detailSubmission.similarity_score > 16
                              ? 'var(--warning-border)'
                              : 'var(--success-border)'
                          }`,
                        }}
                      >
                        <p className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-secondary)' }}>
                          Demo Similarity Score
                        </p>
                        <p
                          className="font-mono-telemetry text-sm font-extrabold"
                          style={{
                            color:
                              detailSubmission.similarity_score > 16
                                ? 'var(--warning-text)'
                                : 'var(--success-text)',
                          }}
                        >
                          {detailSubmission.similarity_score}% Match
                        </p>
                      </div>
                    )}
                </div>

                {detailSubmission.status === 'pending' ? (
                  <form onSubmit={handleRecordSubmission} className="hub-muted space-y-2 p-4 text-xs">
                    <label htmlFor="received-assignment" className="block font-bold">Assignment text received from student</label>
                    <textarea id="received-assignment" className="hub-input w-full p-2" rows={4}
                      value={submissionText} onChange={(e) => setSubmissionText(e.target.value)}
                      required maxLength={12000} />
                    <button type="submit" className="hub-btn-primary px-3 py-2 font-bold"
                      disabled={saving || !submissionText.trim()}>Record Submission</button>
                  </form>
                ) : (
                  <>
                    {/* Deliverable Checklist */}
                    {detailSubmission.deliverables?.length > 0 && (
                      <div>
                        <p
                          className="mb-1.5 text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Listed Deliverables
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {detailSubmission.deliverables.map((item) => (
                            <span
                              key={item}
                              className="inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--success-bg)',
                                border: '1px solid var(--success-border)',
                                color: 'var(--success-text)',
                              }}
                            >
                              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Architectural Write-up */}
                    <div>
                      <p
                        className="mb-1.5 text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Architectural Write-up
                      </p>
                      <div className="hub-muted whitespace-pre-line p-3.5 text-xs leading-relaxed">
                        {detailSubmission.submitted_text}
                      </div>
                    </div>

                    {/* Code Artifact */}
                    {detailSubmission.code_artifact && (
                      <div>
                        <div className="mb-1.5 flex items-center gap-1.5">
                          <Code2 className="h-3.5 w-3.5" style={{ color: 'var(--cyan-text)' }} aria-hidden="true" />
                          <p
                            className="text-[10px] font-bold uppercase tracking-wider"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Submitted Code Artifact
                          </p>
                        </div>
                        <pre
                          className="font-mono-telemetry overflow-x-auto rounded-[6px] p-3.5 text-[11px] leading-relaxed"
                          style={{
                            backgroundColor: 'var(--bg-code)',
                            border: '1px solid var(--border-subtle)',
                            color: '#e2e8f0',
                          }}
                        >
                          <code>{detailSubmission.code_artifact}</code>
                        </pre>
                      </div>
                    )}
                  </>
                )}

                {/* Multi-Criteria Rubric Grader */}
                <form
                  onSubmit={handleCommitEvaluation}
                  className="hub-elevated space-y-3 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider">
                      Multi-Criteria Rubric Grader
                    </h4>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={handleAiAutoEvaluate}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition hover:opacity-90 disabled:opacity-60"
                        style={{
                          backgroundColor: 'var(--accent-soft-bg)',
                          color: 'var(--accent-soft-text)',
                          border: '1px solid var(--accent-soft-border)',
                        }}
                      >
                        <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{aiLoading ? 'Analyzing...' : 'AI Auto-Evaluate'}</span>
                      </button>
                      <span className="font-mono-telemetry text-sm font-extrabold" style={{ color: 'var(--cyan-text)' }}>
                        Total: {computedTotal} / {maxScore}
                      </span>
                    </div>
                  </div>

                  {aiLoading && (
                    <AiPreparingOverlay
                      compact
                      title="AI Grading Co-Pilot Analyzing Submission"
                      subtitle="Evaluating architectural depth, cookie/input security, and code clarity"
                      steps={[
                        'Parsing submitted architectural write-up & deliverables...',
                        'Inspecting code artifact for security & edge-case coverage...',
                        'Calibrating multi-criteria rubric scores...',
                        'Synthesizing constructive faculty feedback...',
                      ]}
                    />
                  )}

                  <AnimatePresence>
                    {!aiLoading && aiInsights && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="rounded-2xl p-3 text-xs space-y-1.5"
                        style={{
                          backgroundColor: 'var(--accent-soft-bg)',
                          border: '1px solid var(--accent-soft-border)',
                        }}
                      >
                        <div className="flex items-center justify-between font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                          <span>AI Co-Pilot Analysis ({aiInsights.engine})</span>
                          <span>Suggested: {aiInsights.suggested_score}/{aiInsights.max_score}</span>
                        </div>
                        {aiInsights.strengths?.length > 0 && (
                          <p>
                            <strong style={{ color: 'var(--success-text)' }}>Strengths:</strong>{' '}
                            {aiInsights.strengths.join(' • ')}
                          </p>
                        )}
                        {aiInsights.gaps?.length > 0 && (
                          <p>
                            <strong style={{ color: 'var(--warning-text)' }}>Gaps:</strong>{' '}
                            {aiInsights.gaps.join(' • ')}
                          </p>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="rubric-arch"
                        className="mb-1 block text-[10px] font-bold uppercase"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Architecture (/{maxArch})
                      </label>
                      <input
                        id="rubric-arch"
                        type="number"
                        step="0.01"
                        min={0}
                        max={maxArch}
                        value={archScore}
                        onChange={(e) => setArchScore(e.target.value)}
                        className="hub-input font-mono-telemetry w-full px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rubric-sec"
                        className="mb-1 block text-[10px] font-bold uppercase"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Security Controls (/{maxSec})
                      </label>
                      <input
                        id="rubric-sec"
                        type="number"
                        step="0.01"
                        min={0}
                        max={maxSec}
                        value={secScore}
                        onChange={(e) => setSecScore(e.target.value)}
                        className="hub-input font-mono-telemetry w-full px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rubric-qual"
                        className="mb-1 block text-[10px] font-bold uppercase"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Code &amp; UX Quality (/{maxQual})
                      </label>
                      <input
                        id="rubric-qual"
                        type="number"
                        step="0.01"
                        min={0}
                        max={maxQual}
                        value={qualScore}
                        onChange={(e) => setQualScore(e.target.value)}
                        className="hub-input font-mono-telemetry w-full px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="rubric-feedback"
                      className="mb-1 block text-[10px] font-bold uppercase"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Evaluation Feedback (Sanitized via nh3)
                    </label>
                    <textarea
                      id="rubric-feedback"
                      rows={2}
                      maxLength={800}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Provide constructive architectural and security feedback..."
                      className="hub-input w-full px-3 py-2 text-xs"
                    />
                  </div>

                  {errorMsg && (
                    <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                      {errorMsg}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="hub-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{saving ? 'Syncing Evaluation...' : 'Commit Rubric Evaluation'}</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
