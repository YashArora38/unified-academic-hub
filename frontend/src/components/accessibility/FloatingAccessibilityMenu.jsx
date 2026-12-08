import { useEffect, useState } from 'react'
import { Accessibility, Contrast, RotateCcw, Type, X } from 'lucide-react'
import { useAccessibility } from '../../context/AccessibilityContext'

export default function FloatingAccessibilityMenu() {
  const [isOpen, setIsOpen] = useState(false)
  const {
    highContrast,
    dyslexiaFont,
    toggleHighContrast,
    toggleDyslexiaFont,
    resetAccessibility,
  } = useAccessibility()

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  const activeCount = Number(highContrast) + Number(dyslexiaFont)

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2.5"
      role="region"
      aria-label="Inclusive Accessibility Controls"
    >
      {isOpen && (
        <div id="a11y-control-panel" className="hub-surface w-80 p-4 shadow-2xl">
          <div
            className="mb-3 flex items-center justify-between border-b pb-2.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2">
              <Accessibility className="h-4 w-4" style={{ color: 'var(--accent-soft-text)' }} aria-hidden="true" />
              <h2 className="text-xs font-bold uppercase tracking-wider">Inclusive Tools</h2>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-1 hover:opacity-80"
              aria-label="Close accessibility menu"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={highContrast}
              onClick={toggleHighContrast}
              className="hub-muted flex w-full items-center justify-between p-3 text-left transition hover:opacity-90"
            >
              <div className="flex items-start gap-2.5">
                <Contrast className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold">High Contrast (WCAG AAA)</p>
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Maximum-luminance palette &amp; crisp borders
                  </p>
                </div>
              </div>
              <span
                className="ml-2 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: highContrast ? 'var(--accent-bg)' : 'var(--bg-surface)',
                  color: highContrast ? 'var(--accent-text)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {highContrast ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={dyslexiaFont}
              onClick={toggleDyslexiaFont}
              className="hub-muted flex w-full items-center justify-between p-3 text-left transition hover:opacity-90"
            >
              <div className="flex items-start gap-2.5">
                <Type className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold">Dyslexia-Friendly Font</p>
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    OpenDyslexic typeface &amp; wider spacing
                  </p>
                </div>
              </div>
              <span
                className="ml-2 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: dyslexiaFont ? 'var(--accent-bg)' : 'var(--bg-surface)',
                  color: dyslexiaFont ? 'var(--accent-text)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {dyslexiaFont ? 'ON' : 'OFF'}
              </span>
            </button>

            {activeCount > 0 && (
              <button
                type="button"
                onClick={resetAccessibility}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold hover:underline"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset accessibility settings
              </button>
            )}
          </div>

          <p className="sr-only" aria-live="polite">
            High contrast mode is {highContrast ? 'enabled' : 'disabled'}. Dyslexia-friendly font is{' '}
            {dyslexiaFont ? 'enabled' : 'disabled'}.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="a11y-control-panel"
        aria-label="Toggle Inclusive Accessibility Menu"
        className="hub-btn-primary flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold shadow-xl transition hover:scale-[1.02]"
      >
        <Accessibility className="h-4 w-4" aria-hidden="true" />
        <span>Accessibility</span>
        {activeCount > 0 && (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-bold"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            {activeCount}
          </span>
        )}
      </button>
    </div>
  )
}
