import { useEffect, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import {
  BookOpen,
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  Send,
  Sparkles,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react'
import apiClient from '../../api/client'
import { localDateKey } from '../../localDate'
import AiPreparingOverlay from '../common/AiPreparingOverlay'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']

const SYLLABUS_PRESETS = [
  {
    label: 'Zero-Trust Security',
    text: 'Zero-Trust Authentication with HttpOnly, Secure, and SameSite=Strict Cookies; Argon2id Password Hashing; SlowAPI Rate Limiting against Brute-Force; Pydantic & nh3 XSS/SQLi Sanitization; WCAG AAA High-Contrast & OpenDyslexic Inclusive EdTech Architecture.',
  },
  {
    label: 'Raft Consensus',
    text: 'Distributed Consensus Algorithms: Raft Leader Election, Log Replication, Safety Guarantees, Split-Brain Mitigation, Quorum Intersection, and CAP Theorem trade-offs in replicated state machines.',
  },
  {
    label: 'Transformer AI',
    text: 'Self-Attention & Transformer Architecture: Scaled Dot-Product Attention, Multi-Head Projections, Positional Encodings, LayerNorm Stability, and Retrieval-Augmented Generation (RAG) for academic tutoring.',
  },
  {
    label: 'OWASP Top 10 & API',
    text: 'OWASP API Security Top 10: Broken Object Level Authorization (IDOR), Prompt Injection in LLM Gateways, SSRF Mitigation via Allowlisted Hosts, CSP Frame-Ancestors, and Cryptographic JWT Rotation.',
  },
  {
    label: 'WCAG AAA EdTech',
    text: 'Universal Design for Learning (UDL) & WCAG AAA: OpenDyslexic Typography, Extended-Time Assessment Accommodations, Keyboard-Only Focus Management, ARIA Live Regions, and Web Speech Read-Aloud Synthesis.',
  },
  {
    label: 'Post-Quantum Crypto',
    text: 'Post-Quantum Cryptography: Lattice-Based Key Encapsulation (ML-KEM / Kyber), Hash-Based Digital Signatures, Harvest-Now-Decrypt-Later Threat Models, and Hybrid TLS 1.3 Key Exchange.',
  },
]

export default function AiToolsWorkspace({
  courseId,
  courseCode,
  onPublishQuiz,
  onOpenQuizInspector,
}) {
  // Syllabus-to-Quiz Generator state
  const [syllabusText, setSyllabusText] = useState(
    'Zero-Trust Authentication with HttpOnly, Secure, and SameSite=Strict Cookies; Argon2id Password Hashing; SlowAPI Rate Limiting against Brute-Force; Pydantic & nh3 XSS/SQLi Sanitization; WCAG AAA High-Contrast & OpenDyslexic Inclusive EdTech Architecture.'
  )
  const [numQuestions, setNumQuestions] = useState(4)
  const [difficulty, setDifficulty] = useState('intermediate')
  const [includeInclusive, setIncludeInclusive] = useState(true)
  const [generatingQuiz, setGeneratingQuiz] = useState(false)
  const [generatedQuiz, setGeneratedQuiz] = useState(null)
  const [quizError, setQuizError] = useState('')
  const [publishing, setPublishing] = useState(false)

  // Lecture Notes Simplifier + Web Speech TTS state
  const [rawNotes, setRawNotes] = useState(
    'In modern distributed academic platforms, storing JSON Web Tokens inside browser localStorage exposes sessions to cross-site scripting (XSS) exfiltration. Instead, issuing short-lived access tokens paired with path-scoped refresh rotation cookies configured with HttpOnly, Secure, and SameSite=Strict protects against both script theft and CSRF attacks while supporting inclusive classroom dashboards.'
  )
  const [readingLevel, setReadingLevel] = useState('dyslexia_friendly')
  const [simplifying, setSimplifying] = useState(false)
  const [simplifiedData, setSimplifiedData] = useState(null)
  const [notesError, setNotesError] = useState('')
  const [isSpeaking, setIsSpeaking] = useState(false)

  // Live Internet Academic Data Fetcher state
  const [liveTopic, setLiveTopic] = useState('Zero Trust Architecture')
  const [fetchingLive, setFetchingLive] = useState(false)
  const [liveResult, setLiveResult] = useState(null)
  const [liveError, setLiveError] = useState('')

  // Astra AI Co-Pilot (Interactive Custom Input) state
  const [astraQuestion, setAstraQuestion] = useState('')
  const [astraUseWeb, setAstraUseWeb] = useState(true)
  const [astraLoading, setAstraLoading] = useState(false)
  const [astraMessages, setAstraMessages] = useState([
    {
      role: 'astra',
      text: 'Hi! I am Astra, your live academic & cybersecurity co-pilot. Ask me anything about your cohort, curriculum design, or live research topics.',
      sources: [],
      engine: 'astra-ready',
    },
  ])
  const [astraError, setAstraError] = useState('')

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  const handleGenerateQuiz = async (e) => {
    e.preventDefault()
    if (!courseId || !syllabusText.trim()) return
    setGeneratingQuiz(true)
    setQuizError('')
    try {
      const { data } = await apiClient.post('/ai/generate-quiz', {
        course_id: courseId,
        syllabus_text: syllabusText.trim(),
        num_questions: Number(numQuestions),
        difficulty,
        include_inclusive_variant: includeInclusive,
      })
      setGeneratedQuiz(data)
    } catch (err) {
      setQuizError(
        err.response?.data?.detail ||
          'Quiz generation blocked—ensure syllabus text has no HTML/script tags.'
      )
    } finally {
      setGeneratingQuiz(false)
    }
  }

  const handlePublishGeneratedQuiz = async () => {
    if (!generatedQuiz || !courseId) return
    setPublishing(true)
    setQuizError('')
    try {
      const maxScore = Number(
        generatedQuiz.questions
          .reduce((acc, q) => acc + (Number(q.points) || 0), 0)
          .toFixed(1)
      )
      await onPublishQuiz({
        course_id: courseId,
        title: generatedQuiz.title,
        description: generatedQuiz.description,
        assessment_type: 'quiz',
        max_score: maxScore > 0 ? maxScore : 100,
        due_date: localDateKey(new Date(Date.now() + 5 * 86400000)),
        inclusive_options: {
          extra_time_percent: 25,
          audio_prompts: true,
          dyslexia_friendly_layout: true,
        },
        questions: generatedQuiz.questions.map((q) => ({
          prompt: q.prompt,
          points: q.points,
          question_type: 'mcq',
          options: q.options,
          correct_option_index: q.correct_option_index,
          explanation: q.explanation,
        })),
      })
      onOpenQuizInspector()
    } catch (err) {
      setQuizError(err.response?.data?.detail || 'Failed to publish generated quiz.')
    } finally {
      setPublishing(false)
    }
  }

  const handleSimplifyNotes = async (e) => {
    e.preventDefault()
    if (!courseId || !rawNotes.trim()) return
    setSimplifying(true)
    setNotesError('')
    try {
      const { data } = await apiClient.post('/ai/simplify-notes', {
        course_id: courseId,
        raw_notes: rawNotes.trim(),
        reading_level: readingLevel,
      })
      setSimplifiedData(data)
    } catch (err) {
      setNotesError(
        err.response?.data?.detail ||
          'Simplification failed—ensure input contains plain text without HTML tags.'
      )
    } finally {
      setSimplifying(false)
    }
  }

  const handleToggleSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !simplifiedData) {
      return
    }
    if (isSpeaking) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(simplifiedData.read_aloud_script)
    utterance.rate = 0.94
    utterance.onend = () => setIsSpeaking(false)
    utterance.onerror = () => setIsSpeaking(false)
    setIsSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  const handleFetchLiveTopic = async (e) => {
    e.preventDefault()
    if (!courseId || !liveTopic.trim()) return
    setFetchingLive(true)
    setLiveError('')
    try {
      const { data } = await apiClient.post('/ai/fetch-live-topic', {
        course_id: courseId,
        topic: liveTopic.trim(),
      })
      setLiveResult(data)
    } catch (err) {
      setLiveError(err.response?.data?.detail || 'Live internet lookup failed.')
    } finally {
      setFetchingLive(false)
    }
  }

  const handleAstraSubmit = async (e) => {
    e.preventDefault()
    const q = astraQuestion.trim()
    if (!courseId || !q) return
    setAstraLoading(true)
    setAstraError('')
    setAstraMessages((prev) => [...prev, { role: 'user', text: q, sources: [] }])
    setAstraQuestion('')
    try {
      const { data } = await apiClient.post('/ai/astra-chat', {
        course_id: courseId,
        question: q,
        include_live_web: astraUseWeb,
      })
      setAstraMessages((prev) => [
        ...prev,
        {
          role: 'astra',
          text: data.answer,
          sources: data.sources || [],
          engine: data.engine,
        },
      ])
    } catch (err) {
      setAstraError(err.response?.data?.detail || 'Astra Co-Pilot request blocked or failed.')
    } finally {
      setAstraLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* TOP BAR: Live Internet Academic Data Fetcher + Rich Multi-Domain Presets */}
      <section className="hub-surface space-y-4 p-5" aria-labelledby="live-web-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-2xl"
              style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="live-web-heading" className="text-sm font-extrabold">
                Live Internet Academic Data &amp; Multi-Domain Presets
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Fetch real-time Wikipedia summaries &amp; OpenAlex peer-reviewed papers, or 1-click load rich syllabus topics
              </p>
            </div>
          </div>
          <span
            className="rounded-full px-3 py-1 text-[11px] font-bold"
            style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)' }}
          >
            SSRF-Safe Live Web
          </span>
        </div>

        <form onSubmit={handleFetchLiveTopic} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            required
            maxLength={140}
            value={liveTopic}
            onChange={(e) => setLiveTopic(e.target.value)}
            placeholder="Search any live academic topic (e.g., Raft Consensus, Quantum Cryptography, Transformer Attention)..."
            className="hub-input flex-1 px-3.5 py-2 text-xs"
            aria-label="Live academic topic search"
          />
          <button
            type="submit"
            disabled={fetchingLive}
            className="hub-btn-primary flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-60"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{fetchingLive ? 'Fetching Live Data...' : 'Fetch Live Web Data'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold" style={{ color: 'var(--text-secondary)' }}>
            Quick Presets:
          </span>
          {SYLLABUS_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSyllabusText(preset.text)
                setRawNotes(preset.text)
                setLiveTopic(preset.label)
              }}
              className="hub-muted rounded-full px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-80"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {liveError && (
          <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
            {liveError}
          </p>
        )}

        {liveResult && (
          <div className="hub-elevated space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold">{liveResult.topic}</p>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Source: {liveResult.source}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSyllabusText(liveResult.summary_text)}
                  className="hub-btn-primary px-3 py-1.5 text-[11px] font-bold"
                >
                  Load into Quiz Generator
                </button>
                <button
                  type="button"
                  onClick={() => setRawNotes(liveResult.summary_text)}
                  className="hub-muted px-3 py-1.5 text-[11px] font-bold"
                >
                  Load into Notes Simplifier
                </button>
              </div>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              {liveResult.summary_text}
            </p>
            {liveResult.papers?.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {liveResult.papers.map((p, idx) => (
                  <div key={idx} className="hub-surface space-y-1 p-2.5 text-[11px]">
                    <p className="font-bold leading-snug">{p.title}</p>
                    <p style={{ color: 'var(--text-secondary)' }}>
                      {p.authors} • {p.published}
                    </p>
                    {p.url && (
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                        style={{ color: 'var(--accent-soft-text)' }}
                      >
                        <span>View Paper</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* LEFT BENTO CARD: AI Syllabus-to-Quiz Generator */}
      <section className="hub-surface space-y-5 p-6 xl:col-span-7" aria-labelledby="ai-quiz-gen-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-2xl"
              style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
            >
              <Wand2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="ai-quiz-gen-heading" className="text-base font-extrabold">
                AI Syllabus-to-Quiz Generator
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Groq Llama 3.3 70B • Inclusive phrasing &amp; 1-click Quiz Inspector publishing
              </p>
            </div>
          </div>

          <span
            className="rounded-full px-3 py-1 text-[11px] font-bold"
            style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
          >
            {courseCode || 'COURSE'}
          </span>
        </div>

        <form onSubmit={handleGenerateQuiz} className="space-y-4">
          <div>
            <label htmlFor="ai-syllabus-input" className="mb-1.5 block text-xs font-bold">
              Syllabus Unit or Lecture Topic (Max 4,000 chars)
            </label>
            <textarea
              id="ai-syllabus-input"
              rows={4}
              required
              maxLength={4000}
              value={syllabusText}
              onChange={(e) => setSyllabusText(e.target.value)}
              placeholder="Paste syllabus objectives, module outcomes, or topic bullets..."
              className="hub-input w-full px-3.5 py-2.5 text-xs leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ai-num-q" className="mb-1 block text-xs font-bold">
                Questions (3–10)
              </label>
              <input
                id="ai-num-q"
                type="number"
                min={3}
                max={10}
                value={numQuestions}
                onChange={(e) => setNumQuestions(e.target.value)}
                className="hub-input w-full px-3 py-2 text-xs font-bold"
              />
            </div>

            <div>
              <label htmlFor="ai-difficulty" className="mb-1 block text-xs font-bold">
                Difficulty Tier
              </label>
              <select
                id="ai-difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="hub-input w-full px-3 py-2 text-xs font-semibold"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <label className="hub-elevated flex items-center gap-2 px-3 py-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={includeInclusive}
                onChange={(e) => setIncludeInclusive(e.target.checked)}
              />
              <span>Dyslexia Variant</span>
            </label>
          </div>

          {quizError && (
            <div
              role="alert"
              className="rounded-2xl p-3 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--danger-bg)',
                border: '1px solid var(--danger-border)',
                color: 'var(--danger-text)',
              }}
            >
              {quizError}
            </div>
          )}

          <button
            type="submit"
            disabled={generatingQuiz}
            className="hub-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{generatingQuiz ? 'Generating Inclusive Quiz...' : 'Generate Quiz with Groq AI'}</span>
          </button>
        </form>

        <AnimatePresence>
          {generatingQuiz && (
            <AiPreparingOverlay
              title="Synthesizing Inclusive Quiz"
              subtitle="Building calibrated MCQs & dyslexia-friendly prompts via Groq AI"
            />
          )}
        </AnimatePresence>

        {/* Generated Quiz Preview & 1-Click Publish */}
        {!generatingQuiz && generatedQuiz && (
          <div
            className="space-y-4 border-t pt-5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold">{generatedQuiz.title}</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Engine: <span className="font-semibold">{generatedQuiz.engine}</span> •{' '}
                  {generatedQuiz.questions.length} Questions
                </p>
              </div>
              <button
                type="button"
                disabled={publishing}
                onClick={handlePublishGeneratedQuiz}
                className="hub-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{publishing ? 'Publishing...' : '1-Click Publish to Quiz Inspector'}</span>
              </button>
            </div>

            <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
              {generatedQuiz.questions.map((q, idx) => (
                <div key={idx} className="hub-elevated space-y-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold">
                      Q{idx + 1}. {q.prompt}
                    </p>
                    <span className="shrink-0 text-[11px] font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                      {q.points} pts
                    </span>
                  </div>

                  {q.simplified_prompt && (
                    <p
                      className="rounded-xl px-2.5 py-1.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--accent-soft-bg)',
                        color: 'var(--accent-soft-text)',
                      }}
                    >
                      Inclusive Phrasing: {q.simplified_prompt}
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((opt, oi) => {
                      const isKey = q.correct_option_index === oi
                      return (
                        <div
                          key={oi}
                          className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px]"
                          style={{
                            backgroundColor: isKey ? 'var(--success-bg)' : 'var(--bg-surface)',
                            color: isKey ? 'var(--success-text)' : 'var(--text-primary)',
                            border: `1px solid ${
                              isKey ? 'var(--success-border)' : 'var(--border-subtle)'
                            }`,
                          }}
                        >
                          <span>
                            <strong>{OPTION_LETTERS[oi]}.</strong> {opt}
                          </span>
                          {isKey && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* RIGHT BENTO CARD: Lecture Notes Simplifier + Web Speech Read Aloud */}
      <section className="hub-surface space-y-5 p-6 xl:col-span-5" aria-labelledby="ai-notes-heading">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)' }}
          >
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="ai-notes-heading" className="text-base font-extrabold">
              Inclusive Notes Simplifier &amp; Audio
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Visual bullet breakdown + Web Speech Read Aloud
            </p>
          </div>
        </div>

        <form onSubmit={handleSimplifyNotes} className="space-y-3.5">
          <div>
            <label htmlFor="ai-raw-notes" className="mb-1.5 block text-xs font-bold">
              Dense Lecture Notes
            </label>
            <textarea
              id="ai-raw-notes"
              rows={5}
              required
              maxLength={4000}
              value={rawNotes}
              onChange={(e) => setRawNotes(e.target.value)}
              className="hub-input w-full px-3.5 py-2.5 text-xs leading-relaxed"
            />
          </div>

          <div>
            <label htmlFor="ai-reading-profile" className="mb-1 block text-xs font-bold">
              Target Accessibility Format
            </label>
            <select
              id="ai-reading-profile"
              value={readingLevel}
              onChange={(e) => setReadingLevel(e.target.value)}
              className="hub-input w-full px-3 py-2 text-xs font-semibold"
            >
              <option value="dyslexia_friendly">Dyslexia-Friendly Chunks</option>
              <option value="concise_bullets">Concise Visual Bullets</option>
              <option value="exam_revision">Quick Exam Revision Sheet</option>
            </select>
          </div>

          {notesError && (
            <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
              {notesError}
            </p>
          )}

          <button
            type="submit"
            disabled={simplifying}
            className="hub-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{simplifying ? 'Simplifying Notes...' : 'Simplify for Inclusive Learning'}</span>
          </button>
        </form>

        {simplifiedData && (
          <div className="space-y-4 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">{simplifiedData.title}</h3>
              <button
                type="button"
                onClick={handleToggleSpeech}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition"
                style={{
                  backgroundColor: isSpeaking ? 'var(--danger-bg)' : 'var(--accent-soft-bg)',
                  color: isSpeaking ? 'var(--danger-text)' : 'var(--accent-soft-text)',
                  border: `1px solid ${
                    isSpeaking ? 'var(--danger-border)' : 'var(--accent-soft-border)'
                  }`,
                }}
              >
                {isSpeaking ? (
                  <>
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Stop Reading</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Listen / Read Aloud</span>
                  </>
                )}
              </button>
            </div>

            <ul className="space-y-2">
              {simplifiedData.summary_bullets.map((bullet, idx) => (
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

            {simplifiedData.key_terms?.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                  Key Vocabulary
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {simplifiedData.key_terms.map((item, idx) => (
                    <div key={idx} className="hub-elevated p-2.5 text-xs">
                      <span className="font-extrabold" style={{ color: 'var(--accent-soft-text)' }}>
                        {item.term}:{' '}
                      </span>
                      <span>{item.definition}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
      </div>

      {/* BOTTOM CARD: Astra AI Co-Pilot (Interactive Custom Input + Live Web Grounding) */}
      <section className="hub-surface space-y-4 p-6" aria-labelledby="astra-copilot-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-2xl"
              style={{ backgroundColor: 'var(--accent-soft-bg)', color: 'var(--accent-soft-text)' }}
            >
              <Bot className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="astra-copilot-heading" className="text-base font-extrabold">
                Astra AI Academic &amp; Security Co-Pilot
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Give Astra any custom prompt — grounded in live cohort telemetry &amp; optional live Wikipedia/OpenAlex web search
              </p>
            </div>
          </div>

          <label className="hub-elevated flex items-center gap-2 px-3 py-1.5 text-xs font-bold">
            <input
              type="checkbox"
              checked={astraUseWeb}
              onChange={(e) => setAstraUseWeb(e.target.checked)}
            />
            <span>Live Web Grounding</span>
          </label>
        </div>

        <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
          {astraMessages.map((msg, idx) => (
            <div
              key={idx}
              className="hub-elevated space-y-1.5 p-3.5 text-xs"
              style={{
                borderLeft: `3px solid ${
                  msg.role === 'user' ? 'var(--cyan-text)' : 'var(--accent-soft-text)'
                }`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold uppercase tracking-wider text-[10px]">
                  {msg.role === 'user' ? 'Faculty Input' : 'Astra Co-Pilot'}
                </span>
                {msg.engine && (
                  <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                    {msg.engine}
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
              {msg.sources?.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  {msg.sources.map((src, si) =>
                    src.startsWith('https://') ? (
                      <a
                        key={si}
                        href={src}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                        style={{ color: 'var(--accent-soft-text)' }}
                      >
                        Source {si + 1}
                      </a>
                    ) : (
                      <span key={si}>{src}</span>
                    )
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {astraError && (
          <p className="text-xs font-semibold" style={{ color: 'var(--danger-text)' }}>
            {astraError}
          </p>
        )}

        <form onSubmit={handleAstraSubmit} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            required
            maxLength={2000}
            value={astraQuestion}
            onChange={(e) => setAstraQuestion(e.target.value)}
            placeholder="Ask Astra anything (e.g., 'Design a 2-week Zero-Trust lab for at-risk students' or 'Explain Raft split-brain')..."
            className="hub-input flex-1 px-3.5 py-2.5 text-xs"
            aria-label="Ask Astra AI Co-Pilot"
          />
          <button
            type="submit"
            disabled={astraLoading}
            className="hub-btn-primary flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-bold disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{astraLoading ? 'Astra Thinking...' : 'Ask Astra'}</span>
          </button>
        </form>
      </section>
    </div>
  )
}
