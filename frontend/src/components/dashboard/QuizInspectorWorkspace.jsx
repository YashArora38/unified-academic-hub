import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FilePlus2,
  HelpCircle,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
  XCircle,
} from 'lucide-react'
import apiClient from '../../api/client'
import AiPreparingOverlay from '../common/AiPreparingOverlay'

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

export default function QuizInspectorWorkspace({
  courseId,
  courseCode,
  assessments,
  initialAssessmentId = '',
  onEvaluate,
  onDeleteAssessment,
  onOpenCreateModal,
  onAiBusyChange,
}) {
  const [subTab, setSubTab] = useState('inspector') // 'inspector' | 'handout'

  // Quiz Inspector State
  const quizzes = useMemo(
    () => assessments.filter((a) => a.assessment_type === 'quiz' || a.assessment_type === 'exam'),
    [assessments]
  )
  const [selectedQuizId, setSelectedQuizId] = useState(initialAssessmentId)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [overrideScore, setOverrideScore] = useState('')
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Lesson Plan & Inclusive Handout Generator State
  const [syllabusTopic, setSyllabusTopic] = useState(
    'Zero-Trust Authentication with HttpOnly, Secure, and SameSite=Strict Cookies; Argon2id Password Hashing; SlowAPI Rate Limiting; Pydantic & nh3 XSS Sanitization; and WCAG AAA Inclusive Classroom Interfaces.'
  )
  const [readingLevel, setReadingLevel] = useState('dyslexia_friendly')
  const [generatingHandout, setGeneratingHandout] = useState(false)
  const [handoutData, setHandoutData] = useState(null)
  const [handoutError, setHandoutError] = useState('')
  const [isSpeaking, setIsSpeaking] = useState(false)

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  const activeQuiz = quizzes.find((q) => q.id === selectedQuizId) || quizzes[0] || null

  const filteredSubmissions = useMemo(() => {
    if (!activeQuiz) return []
    const q = searchQuery.trim().toLowerCase()
    return activeQuiz.submissions.filter(
      (s) =>
        !q ||
        s.full_name?.toLowerCase().includes(q) ||
        s.student_name.toLowerCase().includes(q) ||
        s.roll_number.toLowerCase().includes(q)
    )
  }, [activeQuiz, searchQuery])

  const activeSubmission =
    filteredSubmissions.find((s) => s.student_id === selectedStudentId) ||
    filteredSubmissions[0] ||
    null

  const autoTotal = useMemo(() => {
    if (!activeSubmission?.quiz_answers?.length) return 0
    return activeSubmission.quiz_answers.reduce(
      (sum, item) => sum + (Number(item.points_awarded) || 0),
      0
    )
  }, [activeSubmission])

  useEffect(() => {
    if (!activeSubmission) {
      setOverrideScore('')
      setFeedback('')
      return
    }
    const baseScore =
      activeSubmission.score !== null && activeSubmission.score !== undefined
        ? activeSubmission.score
        : autoTotal
    setOverrideScore(activeSubmission.status === 'pending' ? '' : String(baseScore))
    setFeedback(activeSubmission.feedback || '')
    setErrorMsg('')
  }, [activeSubmission, autoTotal])

  const handleOverrideSubmit = async (e) => {
    e.preventDefault()
    if (!activeQuiz || !activeSubmission) return
    const numScore = Number(overrideScore)
    if (Number.isNaN(numScore) || numScore < 0 || numScore > activeQuiz.max_score) {
      setErrorMsg(`Score must be between 0 and ${activeQuiz.max_score}.`)
      return
    }
    setSaving(true)
    setErrorMsg('')
    try {
      await onEvaluate(activeQuiz.id, activeSubmission.student_id, numScore, feedback.trim())
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to save override.')
    } finally {
      setSaving(false)
    }
  }

  const handleGenerateHandout = async (e) => {
    e.preventDefault()
    if (!courseId || !syllabusTopic.trim()) return
    setGeneratingHandout(true)
    if (onAiBusyChange) onAiBusyChange(true)
    setHandoutError('')
    try {
      const { data } = await apiClient.post('/ai/simplify-notes', {
        course_id: courseId,
        raw_notes: syllabusTopic.trim(),
        reading_level: readingLevel,
      })
      setHandoutData(data)
    } catch (err) {
      setHandoutError(
        err.response?.data?.detail ||
          'Generation blocked—ensure syllabus topic contains plain text without HTML tags.'
      )
    } finally {
      setGeneratingHandout(false)
      if (onAiBusyChange) onAiBusyChange(false)
    }
  }

  const handleToggleSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !handoutData) {
      return
    }
    if (isSpeaking) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(handoutData.read_aloud_script)
    utterance.rate = 0.94
    utterance.onend = () => setIsSpeaking(false)
    utterance.onerror = () => setIsSpeaking(false)
    setIsSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  return (
    <div className="space-y-6">
      {/* Top Calm Mode Bar */}
      <div className="hub-surface flex flex-wrap items-center justify-between gap-3 p-5">
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-2xl p-1"
          style={{ backgroundColor: 'var(--bg-muted)' }}
          role="tablist"
          aria-label="Quizzes and AI tools tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'inspector'}
            onClick={() => setSubTab('inspector')}
            className="rounded-xl px-4 py-2 text-xs font-extrabold transition"
            style={{
              backgroundColor: subTab === 'inspector' ? 'var(--bg-surface)' : 'transparent',
              color: subTab === 'inspector' ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
              boxShadow: subTab === 'inspector' ? 'var(--shadow-sub)' : 'none',
            }}
          >
            Quiz Inspector
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'handout'}
            onClick={() => setSubTab('handout')}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition"
            style={{
              backgroundColor: subTab === 'handout' ? 'var(--bg-surface)' : 'transparent',
              color: subTab === 'handout' ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
              boxShadow: subTab === 'handout' ? 'var(--shadow-sub)' : 'none',
            }}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lesson Plan &amp; Inclusive Handout</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenCreateModal}
          className="hub-btn-primary flex items-center gap-2 px-4 py-2.5 text-xs font-bold"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Make Quiz with AI</span>
        </button>
      </div>

      <AnimatePresence mode="wait">
        {subTab === 'inspector' ? (
          <motion.div
            key="quiz-inspector-tab"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-5"
          >
            <div className="hub-surface flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
                <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  Active Quiz:
                </span>
                {quizzes.length > 0 ? (
                  <select
                    value={activeQuiz?.id || ''}
                    onChange={(e) => {
                      setSelectedQuizId(e.target.value)
                      setSelectedStudentId('')
                    }}
                    aria-label="Select quiz to inspect"
                    className="hub-input min-w-0 max-w-full px-3.5 py-2 text-xs font-bold"
                  >
                    {quizzes.map((qz) => (
                      <option key={qz.id} value={qz.id}>
                        {qz.title} ({qz.max_score} pts • {qz.questions.length} Qs)
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    No quizzes created yet.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenCreateModal}
                  className="inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft-bg)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create / Generate New Quiz</span>
                </button>
                {activeQuiz && onDeleteAssessment && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (window.confirm(`Delete '${activeQuiz.title}' and its submissions?`)) {
                        try {
                          await onDeleteAssessment(activeQuiz.id, activeQuiz.title)
                        } catch {
                          setErrorMsg('Could not delete this assessment. Try again.')
                        }
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-2xl px-3 py-2 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-text)',
                    }}
                    title="Delete selected quiz"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>

            {!activeQuiz ? (
              <div className="hub-surface p-10 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                Click &ldquo;Make Quiz with AI&rdquo; above to generate and publish your first quiz.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left Student List */}
                <div className="hub-surface flex flex-col p-4 lg:col-span-4">
                  <div className="relative mb-3">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                      style={{ color: 'var(--text-muted)' }}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Filter ${activeQuiz.submissions.length} students...`}
                      aria-label="Search quiz examinees"
                      className="hub-input w-full py-2 pl-9 pr-3 text-xs"
                    />
                  </div>

                  <div className="max-h-[620px] space-y-2 overflow-y-auto pr-1">
                    {filteredSubmissions.map((sub) => {
                      const isSelected = activeSubmission?.student_id === sub.student_id
                      const displayScore =
                        sub.score !== null && sub.score !== undefined
                          ? `${sub.score}/${activeQuiz.max_score}`
                          : sub.status === 'pending'
                          ? 'Pending'
                          : 'Review'

                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setSelectedStudentId(sub.student_id)}
                          className="flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left text-xs transition"
                          style={{
                            backgroundColor: isSelected ? 'var(--accent-soft-bg)' : 'var(--bg-elevated)',
                            border: `1px solid ${
                              isSelected ? 'var(--accent-soft-border)' : 'var(--border-subtle)'
                            }`,
                          }}
                        >
                          <div>
                            <div className="font-bold">
                              <span className="font-mono-telemetry mr-1.5" style={{ color: 'var(--accent-soft-text)' }}>
                                {sub.roll_number}
                              </span>
                              {sub.student_name}
                            </div>
                            {sub.accommodations.length > 0 && (
                              <div className="mt-0.5 text-[10px]" style={{ color: 'var(--accent-soft-text)' }}>
                                {sub.accommodations.join(' • ')}
                              </div>
                            )}
                          </div>
                          <span
                            className="font-mono-telemetry ml-2 shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor:
                                sub.status === 'pending' ? 'var(--danger-bg)' : 'var(--bg-surface)',
                              color:
                                sub.status === 'pending'
                                  ? 'var(--danger-text)'
                                  : sub.status === 'submitted'
                                  ? 'var(--warning-text)'
                                  : 'var(--success-text)',
                            }}
                          >
                            {displayScore}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Right Question-by-Question Quiz Paper Inspector */}
                <div className="hub-surface space-y-5 p-6 lg:col-span-8">
                  {activeSubmission && (
                    <>
                      <div
                        className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-telemetry text-xs font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                              {activeSubmission.roll_number}
                            </span>
                            <h3 className="text-base font-extrabold">{activeSubmission.student_name}</h3>
                          </div>
                          {activeSubmission.accommodations.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {activeSubmission.accommodations.map((acc) => (
                                <span
                                  key={acc}
                                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                                  style={{
                                    backgroundColor: 'var(--accent-soft-bg)',
                                    color: 'var(--accent-soft-text)',
                                  }}
                                >
                                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                                  {acc}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                            Auto-Graded Score
                          </p>
                          <p className="font-mono-telemetry text-xl font-extrabold" style={{ color: 'var(--accent-soft-text)' }}>
                            {activeSubmission.status === 'pending'
                              ? 'Not Submitted'
                              : `${autoTotal} / ${activeQuiz.max_score}`}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3.5">
                        {activeQuiz.questions.map((q, qIndex) => {
                          const qId = q.id || `${activeQuiz.id}-q${qIndex + 1}`
                          const studentAnswer = activeSubmission.quiz_answers?.find(
                            (qa) => qa.question_id === qId
                          )
                          const selectedIdx = studentAnswer?.selected_option_index
                          const correctIdx = q.correct_option_index
                          const isCorrect = studentAnswer?.is_correct

                          return (
                            <div key={qId} className="hub-elevated space-y-3 p-4">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2">
                                  <span
                                    className="mt-0.5 rounded-lg px-2 py-0.5 text-[10px] font-extrabold"
                                    style={{
                                      backgroundColor: 'var(--accent-soft-bg)',
                                      color: 'var(--accent-soft-text)',
                                    }}
                                  >
                                    Q{qIndex + 1}
                                  </span>
                                  <p className="text-xs font-bold leading-relaxed">{q.prompt}</p>
                                </div>
                                <span
                                  className="font-mono-telemetry shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                                  style={{
                                    backgroundColor:
                                      isCorrect === true
                                        ? 'var(--success-bg)'
                                        : isCorrect === false
                                        ? 'var(--danger-bg)'
                                        : 'var(--bg-surface)',
                                    color:
                                      isCorrect === true
                                        ? 'var(--success-text)'
                                        : isCorrect === false
                                        ? 'var(--danger-text)'
                                        : 'var(--text-secondary)',
                                  }}
                                >
                                  {studentAnswer ? `${studentAnswer.points_awarded}/${q.points}` : `0/${q.points}`} pts
                                </span>
                              </div>

                              {q.options?.length > 0 && (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {q.options.map((optText, optIdx) => {
                                    const isStudentChoice = selectedIdx === optIdx
                                    const isAnswerKey = correctIdx === optIdx

                                    let borderColor = 'var(--border-subtle)'
                                    let bgColor = 'var(--bg-surface)'
                                    let textColor = 'var(--text-primary)'

                                    if (isAnswerKey) {
                                      borderColor = 'var(--success-border)'
                                      bgColor = 'var(--success-bg)'
                                      textColor = 'var(--success-text)'
                                    } else if (isStudentChoice && !isAnswerKey) {
                                      borderColor = 'var(--danger-border)'
                                      bgColor = 'var(--danger-bg)'
                                      textColor = 'var(--danger-text)'
                                    }

                                    return (
                                      <div
                                        key={optIdx}
                                        className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                                        style={{
                                          backgroundColor: bgColor,
                                          border: `1px solid ${borderColor}`,
                                          color: textColor,
                                        }}
                                      >
                                        <span className="flex items-start gap-2">
                                          <span className="font-mono-telemetry font-bold">
                                            {OPTION_LETTERS[optIdx]}.
                                          </span>
                                          <span>{optText}</span>
                                        </span>

                                        <span className="flex shrink-0 items-center gap-1 text-[10px] font-bold">
                                          {isStudentChoice && <span>Selected</span>}
                                          {isAnswerKey && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                          {isStudentChoice && !isAnswerKey && (
                                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                          )}
                                        </span>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}

                              {q.explanation && (
                                <p className="flex items-start gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                  <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>
                                    <strong>Rationale:</strong> {q.explanation}
                                  </span>
                                </p>
                              )}
                            </div>
                          )
                        })}
                      </div>

                      <form
                        onSubmit={handleOverrideSubmit}
                        className="hub-elevated flex flex-wrap items-end gap-3 p-4"
                      >
                        <div>
                          <label
                            htmlFor="quiz-override-score"
                            className="mb-1 block text-[11px] font-bold"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Score Override (Max {activeQuiz.max_score})
                          </label>
                          <input
                            id="quiz-override-score"
                            type="number"
                            step="0.5"
                            min={0}
                            max={activeQuiz.max_score}
                            required
                            value={overrideScore}
                            onChange={(e) => setOverrideScore(e.target.value)}
                            className="hub-input font-mono-telemetry w-32 px-3 py-1.5 text-xs font-bold"
                          />
                        </div>

                        <div className="min-w-[220px] flex-1">
                          <label
                            htmlFor="quiz-override-feedback"
                            className="mb-1 block text-[11px] font-bold"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Faculty Note
                          </label>
                          <input
                            id="quiz-override-feedback"
                            type="text"
                            maxLength={400}
                            value={feedback}
                            onChange={(e) => setFeedback(e.target.value)}
                            placeholder="Add feedback or accommodation note..."
                            className="hub-input w-full px-3 py-1.5 text-xs"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={saving}
                          className="hub-btn-primary px-4 py-2 text-xs font-bold disabled:opacity-60"
                        >
                          {saving ? 'Saving...' : 'Save Override'}
                        </button>

                        {errorMsg && (
                          <p className="w-full text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                            {errorMsg}
                          </p>
                        )}
                      </form>
                    </>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        ) : (
          /* LESSON PLAN & INCLUSIVE HANDOUT GENERATOR */
          <motion.div
            key="lesson-handout-tab"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <section className="hub-surface space-y-4 p-7 lg:col-span-5" aria-labelledby="lesson-form-heading">
              <div className="flex items-center justify-between">
                <div>
                  <h2 id="lesson-form-heading" className="text-base font-extrabold">
                    AI Lesson Plan &amp; Handout
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Generate a 45-minute lecture outline + dyslexia-friendly student summary
                  </p>
                </div>
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
                >
                  {courseCode}
                </span>
              </div>

              <form onSubmit={handleGenerateHandout} className="space-y-4">
                <div>
                  <label htmlFor="lesson-topic-input" className="mb-1.5 block text-xs font-bold">
                    Syllabus Topic or Lecture Notes
                  </label>
                  <textarea
                    id="lesson-topic-input"
                    rows={6}
                    required
                    maxLength={4000}
                    value={syllabusTopic}
                    onChange={(e) => setSyllabusTopic(e.target.value)}
                    placeholder="Paste syllabus unit or dense lecture notes..."
                    className="hub-input w-full px-3.5 py-2.5 text-xs leading-relaxed"
                  />
                </div>

                <div>
                  <label htmlFor="lesson-reading-level" className="mb-1.5 block text-xs font-bold">
                    Student Handout Format
                  </label>
                  <select
                    id="lesson-reading-level"
                    value={readingLevel}
                    onChange={(e) => setReadingLevel(e.target.value)}
                    className="hub-input w-full px-3 py-2 text-xs font-semibold"
                  >
                    <option value="dyslexia_friendly">Dyslexia-Friendly Chunks</option>
                    <option value="concise_bullets">Concise Visual Summary</option>
                    <option value="exam_revision">Quick Exam Revision Guide</option>
                  </select>
                </div>

                {handoutError && (
                  <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                    {handoutError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={generatingHandout}
                  className="hub-btn-primary flex w-full items-center justify-center gap-2 py-3 text-xs font-bold disabled:opacity-60"
                >
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {generatingHandout
                      ? 'Preparing Lesson Outline...'
                      : 'Generate 45-Min Plan & Handout'}
                  </span>
                </button>
              </form>
            </section>

            <section className="hub-surface space-y-5 p-7 lg:col-span-7" aria-label="Generated Lesson Outline and Handout">
              <AnimatePresence mode="wait">
                {generatingHandout ? (
                  <AiPreparingOverlay
                    key="handout-loading"
                    title="Crafting 45-Minute Lecture Plan"
                    subtitle="Structuring pacing blocks, plain-language handout bullets, and audio script"
                    steps={[
                      'Extracting core concepts from your syllabus topic...',
                      'Organizing 45-minute lecture pacing blocks...',
                      'Simplifying student handout for dyslexia readability...',
                      'Preparing spoken audio summary script...',
                    ]}
                  />
                ) : !handoutData ? (
                  <div
                    key="handout-empty"
                    className="flex h-full min-h-[260px] flex-col items-center justify-center text-center"
                  >
                    <BookOpen className="h-8 w-8" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                    <p className="mt-3 text-sm font-bold">Ready to synthesize your lecture</p>
                    <p className="mt-1 max-w-sm text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Paste any syllabus topic on the left to generate a structured 45-minute teaching outline and accessible student handout.
                    </p>
                  </div>
                ) : (
                  <motion.div
                    key="handout-ready"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold">{handoutData.title}</h3>
                        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Generated via {handoutData.engine}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleSpeech}
                        className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition"
                        style={{
                          backgroundColor: isSpeaking ? 'var(--danger-bg)' : 'var(--accent-soft-bg)',
                          color: isSpeaking ? 'var(--danger-text)' : 'var(--accent-soft-text)',
                        }}
                      >
                        {isSpeaking ? (
                          <>
                            <Square className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Stop Audio</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Read Aloud</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* 45-Minute Lecture Outline */}
                    {handoutData.lesson_outline?.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                          45-Minute Lecture Outline
                        </p>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {handoutData.lesson_outline.map((seg, i) => (
                            <div key={i} className="hub-elevated space-y-1 p-3.5">
                              <div className="flex items-center gap-1.5 text-[11px] font-extrabold" style={{ color: 'var(--accent-soft-text)' }}>
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                <span>{seg.time_block}</span>
                              </div>
                              <p className="text-xs font-bold">{seg.phase}</p>
                              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                                {seg.activity}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Dyslexia-Friendly Student Summary */}
                    <div className="space-y-2.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                        Inclusive Student Handout
                      </p>
                      <ul className="space-y-2">
                        {handoutData.summary_bullets.map((bullet, idx) => (
                          <li key={idx} className="hub-elevated flex items-start gap-2.5 p-3 text-xs leading-relaxed">
                            <span
                              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold"
                              style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-text)' }}
                            >
                              {idx + 1}
                            </span>
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
