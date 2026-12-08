import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Sparkles } from 'lucide-react'

const DEFAULT_STEPS = [
  'Scanning syllabus concepts & learning objectives...',
  'Calibrating cognitive difficulty & distractor options...',
  'Applying inclusive Dyslexia & extended-time accommodations...',
  'Verifying answer keys & sanitizing output...',
]

export default function AiPreparingOverlay({
  title = 'Groq AI Synthesizing',
  subtitle = 'Building verified, inclusive academic output via Llama 3.3 70B',
  steps = DEFAULT_STEPS,
  compact = false,
}) {
  const [stepIndex, setStepIndex] = useState(0)

  useEffect(() => {
    setStepIndex(0)
    const timer = window.setInterval(() => {
      setStepIndex((prev) => (prev + 1) % steps.length)
    }, 1500)
    return () => window.clearInterval(timer)
  }, [steps.length])

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      role="status"
      aria-live="polite"
      className={`ai-aurora-card relative overflow-hidden rounded-3xl ${compact ? 'p-5' : 'p-7'}`}
    >
      {/* Subtle Aurora Glow Backdrop */}
      <motion.div
        aria-hidden="true"
        animate={{ opacity: [0.35, 0.65, 0.35], scale: [1, 1.08, 1] }}
        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full blur-2xl"
        style={{
          background:
            'radial-gradient(circle, rgba(75,137,220,0.32) 0%, rgba(99,102,241,0.18) 50%, rgba(6,182,212,0) 75%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Pulsing Neural / Sparkle Orb with Concentric Ripple Rings */}
        <div className={`relative flex items-center justify-center ${compact ? 'h-16 w-16' : 'h-20 w-20'}`}>
          {[0, 1, 2].map((ring) => (
            <motion.span
              key={ring}
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0.7 }}
              animate={{ scale: [0.75, 1.65], opacity: [0.6, 0] }}
              transition={{
                duration: 2.2,
                repeat: Infinity,
                delay: ring * 0.65,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute inset-0 rounded-full"
              style={{
                border: '2px solid rgba(75, 137, 220, 0.45)',
              }}
            />
          ))}

          <motion.div
            animate={{ scale: [1, 1.08, 1], rotate: [0, 6, -6, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            className={`relative flex items-center justify-center rounded-full shadow-lg ${
              compact ? 'h-12 w-12' : 'h-14 w-14'
            }`}
            style={{
              background: 'linear-gradient(135deg, #4B89DC 0%, #6366F1 55%, #06B6D4 100%)',
              color: '#FFFFFF',
            }}
          >
            <Sparkles className={compact ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden="true" />
          </motion.div>
        </div>

        <h3 className="mt-3 text-sm font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h3>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          {subtitle}
        </p>

        {/* Animated Shimmer Progress Bar */}
        <div
          className="relative mt-4 h-2 w-full max-w-sm overflow-hidden rounded-full"
          style={{
            backgroundColor: 'var(--bg-muted)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <motion.div
            aria-hidden="true"
            animate={{ x: ['-100%', '220%'] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
            className="h-full w-1/2 rounded-full"
            style={{
              background: 'linear-gradient(90deg, transparent 0%, #4B89DC 35%, #6366F1 65%, #06B6D4 100%)',
            }}
          />
        </div>

        {/* Live Multi-Step Status Ticker */}
        <div className="mt-3.5 min-h-[24px] w-full max-w-md overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.p
              key={stepIndex}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="text-xs font-bold"
              style={{ color: 'var(--accent-soft-text)' }}
            >
              {steps[stepIndex]}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Compact Progress Pills */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
          {steps.map((label, idx) => {
            const done = idx < stepIndex
            const active = idx === stepIndex
            return (
              <span
                key={label}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition"
                style={{
                  backgroundColor: active
                    ? 'var(--accent-bg)'
                    : done
                    ? 'var(--success-bg)'
                    : 'var(--bg-surface)',
                  color: active
                    ? 'var(--accent-text)'
                    : done
                    ? 'var(--success-text)'
                    : 'var(--text-muted)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {done && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                <span>Step {idx + 1}</span>
              </span>
            )
          })}
        </div>
      </div>
    </motion.div>
  )
}
