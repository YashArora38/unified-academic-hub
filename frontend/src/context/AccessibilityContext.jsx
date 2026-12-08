import { createContext, useContext, useEffect, useState } from 'react'

const AccessibilityContext = createContext(null)
const STORAGE_KEY = 'uhub_a11y_prefs'

function readSavedPreferences() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { highContrast: false, dyslexiaFont: false }
    const parsed = JSON.parse(raw)
    return {
      highContrast: Boolean(parsed?.highContrast),
      dyslexiaFont: Boolean(parsed?.dyslexiaFont),
    }
  } catch {
    return { highContrast: false, dyslexiaFont: false }
  }
}

/**
 * Manages non-sensitive UI accessibility preferences (High Contrast & OpenDyslexic).
 * Never stores credentials or personal user data.
 */
export function AccessibilityProvider({ children }) {
  const [prefs, setPrefs] = useState(readSavedPreferences)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event) => setPrefersReducedMotion(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.contrast = prefs.highContrast ? 'high' : 'standard'
    root.dataset.dyslexia = prefs.dyslexiaFont ? 'true' : 'false'

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }, [prefs])

  const toggleHighContrast = () => {
    setPrefs((prev) => ({ ...prev, highContrast: !prev.highContrast }))
  }

  const toggleDyslexiaFont = () => {
    setPrefs((prev) => ({ ...prev, dyslexiaFont: !prev.dyslexiaFont }))
  }

  const resetAccessibility = () => {
    setPrefs({ highContrast: false, dyslexiaFont: false })
  }

  return (
    <AccessibilityContext.Provider
      value={{
        highContrast: prefs.highContrast,
        dyslexiaFont: prefs.dyslexiaFont,
        prefersReducedMotion,
        toggleHighContrast,
        toggleDyslexiaFont,
        resetAccessibility,
      }}
    >
      {children}
    </AccessibilityContext.Provider>
  )
}

export function useAccessibility() {
  const ctx = useContext(AccessibilityContext)
  if (!ctx) {
    throw new Error('useAccessibility must be used inside AccessibilityProvider')
  }
  return ctx
}
