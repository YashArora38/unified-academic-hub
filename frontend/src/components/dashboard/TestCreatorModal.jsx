import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  CheckCircle2,
  FilePlus2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import apiClient from '../../api/client'
import { localDateKey } from '../../localDate'
import AiPreparingOverlay from '../common/AiPreparingOverlay'

const EMPTY_QUESTION = () => ({
  prompt: '',
  simplified_prompt: '',
  points: 10,
  question_type: 'mcq',
  options: ['Option A', 'Option B', 'Option C', 'Option D'],
  correct_option_index: 0,
  explanation: '',
})

const DIFFICULTY_OPTIONS = [
  { id: 'beginner', label: 'Foundational' },
  { id: 'intermediate', label: 'Applied' },
  { id: 'advanced', label: 'Challenge' },
]

const QUESTION_COUNTS = [3, 5, 8, 10]
const OPTION_LETTERS = ['A', 'B', 'C', 'D']

export default function TestCreatorModal({ courseId, courseCode, onClose, onCreate, onAiBusyChange }) {
  // 'ai_prompt' -> 'ai_review' OR 'manual'
  const [mode, setMode] = useState('ai')
  const [aiStage, setAiStage] = useState('prompt') // 'prompt' | 'synthesizing' | 'review'

  // AI Prompt fields
  const [syllabusText, setSyllabusText] = useState('')
  const [aiNumQuestions, setAiNumQuestions] = useState(5)
  const [aiDifficulty, setAiDifficulty] = useState('intermediate')
  const [aiIncludeInclusive, setAiIncludeInclusive] = useState(true)
  const [aiEngineLabel, setAiEngineLabel] = useState('')

  // Shared Editable Assessment State (auto-populated by AI or filled manually)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [assessmentType, setAssessmentType] = useState('quiz')
  const [maxScore, setMaxScore] = useState(25)
  const [dueDate, setDueDate] = useState(() => {
    const due = new Date()
    due.setDate(due.getDate() + 5)
    return localDateKey(due)
  })
  const [extraTimePercent, setExtraTimePercent] = useState(25)
  const [audioPrompts, setAudioPrompts] = useState(true)
  const [dyslexiaLayout, setDyslexiaLayout] = useState(true)
  const [questions, setQuestions] = useState([EMPTY_QUESTION()])
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const switchMode = (targetMode) => {
    setMode(targetMode)
    setErrorMsg('')
    if (targetMode === 'ai' && aiStage === 'synthesizing') {
      setAiStage('prompt')
    }
  }

  const addQuestion = () => {
    setQuestions((prev) => [...prev, EMPTY_QUESTION()])
  }

  const updateQuestion = (index, field, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, [field]: value } : q))
    )
  }

  const updateOption = (qIndex, optIndex, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIndex
          ? {
              ...q,
              options: q.options.map((opt, oi) => (oi === optIndex ? value : opt)),
            }
          : q
      )
    )
  }

  const removeQuestion = (index) => {
    setQuestions((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleGenerateWithAi = async (e) => {
    e.preventDefault()
    if (!courseId || !syllabusText.trim()) {
      setErrorMsg('Please paste lecture notes or syllabus topics first.')
      return
    }
    setErrorMsg('')
    setAiStage('synthesizing')
    if (onAiBusyChange) onAiBusyChange(true)
    try {
      const { data } = await apiClient.post('/ai/generate-quiz', {
        course_id: courseId,
        syllabus_text: syllabusText.trim(),
        num_questions: Number(aiNumQuestions),
        difficulty: aiDifficulty,
        include_inclusive_variant: aiIncludeInclusive,
      })

      const mappedQuestions = (data.questions || []).map((q) => ({
        prompt: q.prompt || '',
        simplified_prompt: q.simplified_prompt || '',
        points: Number(q.points) || 10,
        question_type: 'mcq',
        options:
          Array.isArray(q.options) && q.options.length > 0
            ? q.options
            : ['Option A', 'Option B', 'Option C', 'Option D'],
        correct_option_index:
          typeof q.correct_option_index === 'number' ? q.correct_option_index : 0,
        explanation: q.explanation || '',
      }))

      const totalPts = Number(
        mappedQuestions.reduce((acc, q) => acc + (Number(q.points) || 0), 0).toFixed(1)
      )

      setTitle(data.title || `${courseCode || ''} AI Diagnostic Quiz`)
      setDescription(data.description || '')
      setAssessmentType('quiz')
      setMaxScore(totalPts > 0 ? totalPts : 100)
      setExtraTimePercent(aiIncludeInclusive ? 25 : 0)
      setAudioPrompts(aiIncludeInclusive)
      setDyslexiaLayout(aiIncludeInclusive)
      setQuestions(mappedQuestions.length > 0 ? mappedQuestions : [EMPTY_QUESTION()])
      setAiEngineLabel(data.engine)
      setAiStage('review')
    } catch (err) {
      setAiStage('prompt')
      setErrorMsg(
        err.response?.data?.detail ||
          'AI generation failed—ensure notes contain plain text without HTML/script tags.'
      )
    } finally {
      if (onAiBusyChange) onAiBusyChange(false)
    }
  }

  const handlePublish = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMsg('')
    try {
      const cleanedQuestions = questions
        .filter((q) => q.prompt.trim().length > 0)
        .map((q) => ({
          prompt: q.prompt.trim(),
          points: Number(q.points) || 10,
          question_type: assessmentType === 'assignment' ? 'short_answer' : 'mcq',
          options:
            assessmentType === 'assignment'
              ? []
              : q.options.map((o) => o.trim()).filter(Boolean),
          correct_option_index:
            assessmentType === 'assignment' ? null : Number(q.correct_option_index) || 0,
          explanation: (q.explanation || '').trim(),
        }))

      await onCreate({
        course_id: courseId,
        title: title.trim(),
        description: description.trim(),
        assessment_type: assessmentType,
        max_score: Number(maxScore),
        due_date: dueDate,
        inclusive_options: {
          extra_time_percent: Number(extraTimePercent),
          audio_prompts: audioPrompts,
          dyslexia_friendly_layout: dyslexiaLayout,
        },
        questions: cleanedQuestions,
      })
      onClose()
    } catch (err) {
      const detail = err.response?.data?.detail
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : 'Validation failed: HTML/script tags and unsafe syntax are blocked.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const showEditableForm = mode === 'manual' || (mode === 'ai' && aiStage === 'review')

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-test-heading"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        className="hub-surface max-h-[92vh] w-full max-w-3xl overflow-y-auto p-6 shadow-2xl"
      >
        {/* Header */}
        <div
          className="mb-4 flex items-center justify-between border-b pb-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-2xl"
              style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="create-test-heading" className="text-sm font-extrabold">
                Publish Inclusive Quiz / Assignment
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {courseCode ? `${courseCode} • ` : ''}Make with Groq AI, inspect keys, and verify before publishing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 hover:opacity-80"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Mode Switcher */}
        <div
          className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl p-1.5"
          style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border-subtle)' }}
          role="tablist"
          aria-label="Assessment creation mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ai'}
            onClick={() => switchMode('ai')}
            className="flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-extrabold transition"
            style={{
              backgroundColor: mode === 'ai' ? 'var(--accent-bg)' : 'transparent',
              color: mode === 'ai' ? 'var(--accent-text)' : 'var(--text-secondary)',
              boxShadow: mode === 'ai' ? 'var(--shadow-sub)' : 'none',
            }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Make with AI (From Notes)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            onClick={() => switchMode('manual')}
            className="flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-extrabold transition"
            style={{
              backgroundColor: mode === 'manual' ? 'var(--bg-surface)' : 'transparent',
              color: mode === 'manual' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: mode === 'manual' ? 'var(--shadow-sub)' : 'none',
            }}
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Manual Entry</span>
          </button>
        </div>

        <AnimatePresence mode="wait">
          {/* AI STEP 1: PROMPT */}
          {mode === 'ai' && aiStage === 'prompt' && (
            <motion.form
              key="ai-prompt-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onSubmit={handleGenerateWithAi}
              className="space-y-4"
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="modal-syllabus-notes" className="text-xs font-bold">
                    Paste Lecture Notes / Syllabus Topic
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSyllabusText(
                        'Zero-Trust JWT cookie architecture using HttpOnly, Secure, and SameSite=Strict attributes; Argon2id password hashing; SlowAPI brute-force rate limiting; nh3 XSS sanitization; and WCAG AAA high-contrast / OpenDyslexic accessibility.'
                      )
                    }
                    className="text-[11px] font-bold hover:underline"
                    style={{ color: 'var(--accent-soft-text)' }}
                  >
                    Fill sample topic
                  </button>
                </div>
                <textarea
                  id="modal-syllabus-notes"
                  rows={5}
                  required
                  maxLength={4000}
                  value={syllabusText}
                  onChange={(e) => setSyllabusText(e.target.value)}
                  placeholder="Paste syllabus module notes, lecture summary, or learning outcomes..."
                  className="hub-input w-full px-3.5 py-2.5 text-xs leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-xs font-bold">Number of Questions</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {QUESTION_COUNTS.map((cnt) => {
                      const active = Number(aiNumQuestions) === cnt
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setAiNumQuestions(cnt)}
                          className="rounded-xl py-2 text-xs font-extrabold transition"
                          style={{
                            backgroundColor: active ? 'var(--accent-bg)' : 'var(--bg-elevated)',
                            color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {cnt}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-bold">Difficulty</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DIFFICULTY_OPTIONS.map((opt) => {
                      const active = aiDifficulty === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAiDifficulty(opt.id)}
                          className="rounded-xl py-2 text-xs font-bold transition"
                          style={{
                            backgroundColor: active ? 'var(--accent-bg)' : 'var(--bg-elevated)',
                            color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <label className="hub-elevated flex items-center gap-2.5 p-3.5 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={aiIncludeInclusive}
                  onChange={(e) => setAiIncludeInclusive(e.target.checked)}
                />
                <span>Include Dyslexia-Friendly &amp; Extended Time Accommodations (+25%)</span>
              </label>

              {errorMsg && (
                <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="hub-muted px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  className="hub-btn-primary flex items-center gap-2 px-5 py-2.5 text-xs font-extrabold"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Generate Quiz with AI</span>
                </motion.button>
              </div>
            </motion.form>
          )}

          {/* AI STEP 2: SYNTHESIZING OVERLAY */}
          {mode === 'ai' && aiStage === 'synthesizing' && (
            <AiPreparingOverlay
              key="ai-synthesizing-view"
              title="Preparing Inclusive Quiz Draft"
              subtitle="Groq Llama 3.3 70B is generating MCQs, distractors, and answer keys"
            />
          )}

          {/* STEP 3 (OR MANUAL MODE): EDITABLE VERIFICATION & PUBLISH */}
          {showEditableForm && (
            <motion.form
              key="verify-publish-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onSubmit={handlePublish}
              className="space-y-4"
            >
              {mode === 'ai' && aiStage === 'review' && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3.5 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--success-bg)',
                    border: '1px solid var(--success-border)',
                    color: 'var(--success-text)',
                  }}
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      AI Draft Generated ({aiEngineLabel}) — Review, edit any question or answer key below, then Verify &amp; Publish
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAiStage('prompt')}
                    className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800"
                  >
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                    Re-prompt AI
                  </button>
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider" htmlFor="test-title">
                  Title
                </label>
                <input
                  id="test-title"
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Quiz 3: Zero-Trust Web Cookies & CSP"
                  className="hub-input w-full px-3 py-2 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider" htmlFor="test-type">
                    Assessment Type
                  </label>
                  <select
                    id="test-type"
                    value={assessmentType}
                    onChange={(e) => setAssessmentType(e.target.value)}
                    className="hub-input w-full px-3 py-2 text-xs font-semibold"
                  >
                    <option value="quiz">Quiz (MCQ Auto-Key)</option>
                    <option value="assignment">Assignment (Rubric)</option>
                    <option value="exam">Exam</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider" htmlFor="test-max">
                    Max Score
                  </label>
                  <input
                    id="test-max"
                    type="number"
                    min={1}
                    max={1000}
                    required
                    value={maxScore}
                    onChange={(e) => setMaxScore(e.target.value)}
                    className="hub-input font-mono-telemetry w-full px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider" htmlFor="test-due">
                    Due Date
                  </label>
                  <input
                    id="test-due"
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="hub-input font-mono-telemetry w-full px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider" htmlFor="test-desc">
                  Instructions
                </label>
                <textarea
                  id="test-desc"
                  rows={2}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Clear, chunked directions for all learners..."
                  className="hub-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="hub-muted p-3">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-soft-text)' }}>
                  Inclusive Accommodation Flags
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <span>Extra Time %</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={extraTimePercent}
                      onChange={(e) => setExtraTimePercent(e.target.value)}
                      className="hub-input font-mono-telemetry w-16 px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={audioPrompts}
                      onChange={(e) => setAudioPrompts(e.target.checked)}
                    />
                    <span>Audio Prompts</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={dyslexiaLayout}
                      onChange={(e) => setDyslexiaLayout(e.target.checked)}
                    />
                    <span>Dyslexia Layout</span>
                  </label>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider">
                    Questions &amp; Verified Key ({questions.length})
                  </span>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="flex items-center gap-1 text-xs font-bold underline"
                    style={{ color: 'var(--accent-soft-text)' }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Question
                  </button>
                </div>

                <div className="space-y-3">
                  {questions.map((q, index) => (
                    <div key={index} className="hub-muted space-y-2 p-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-lg px-2 py-1 text-[10px] font-extrabold"
                          style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
                        >
                          Q{index + 1}
                        </span>
                        <input
                          type="text"
                          placeholder={`Question ${index + 1} prompt`}
                          value={q.prompt}
                          onChange={(e) => updateQuestion(index, 'prompt', e.target.value)}
                          className="hub-input flex-1 px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={q.points}
                          onChange={(e) => updateQuestion(index, 'points', e.target.value)}
                          aria-label={`Points for question ${index + 1}`}
                          className="hub-input font-mono-telemetry w-20 px-2 py-1.5 text-xs font-bold"
                        />
                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeQuestion(index)}
                            aria-label={`Remove question ${index + 1}`}
                            className="rounded p-1.5 hover:opacity-75"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {q.simplified_prompt && (
                        <p
                          className="rounded-xl px-2.5 py-1 text-[11px] font-medium"
                          style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
                        >
                          Dyslexia-Friendly Phrasing: {q.simplified_prompt}
                        </p>
                      )}

                      {assessmentType !== 'assignment' && (
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {q.options.map((opt, oi) => {
                            const isCorrect = q.correct_option_index === oi
                            return (
                              <div
                                key={oi}
                                className="flex items-center gap-1.5 rounded-xl px-2 py-1"
                                style={{
                                  backgroundColor: isCorrect ? 'var(--success-bg)' : 'var(--bg-surface)',
                                  border: `1px solid ${
                                    isCorrect ? 'var(--success-border)' : 'var(--border-subtle)'
                                  }`,
                                }}
                              >
                                <input
                                  type="radio"
                                  name={`correct-${index}`}
                                  checked={isCorrect}
                                  onChange={() => updateQuestion(index, 'correct_option_index', oi)}
                                  aria-label={`Mark option ${OPTION_LETTERS[oi]} correct for question ${index + 1}`}
                                />
                                <span className="text-[10px] font-extrabold">{OPTION_LETTERS[oi]}.</span>
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => updateOption(index, oi, e.target.value)}
                                  className="w-full bg-transparent px-1 py-0.5 text-[11px] focus:outline-none"
                                />
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="hub-muted px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={submitting}
                  className="hub-btn-primary flex items-center gap-1.5 px-5 py-2.5 text-xs font-extrabold disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'Publishing...'
                      : mode === 'ai'
                      ? 'Verify & Publish Assessment'
                      : 'Publish Assessment'}
                  </span>
                </motion.button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  )
}
