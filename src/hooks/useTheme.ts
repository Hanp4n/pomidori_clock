import { useEffect, useState } from 'react'

const STORAGE_KEY = 'theme'

export const resolveDark = (stored: string | null, systemDark: boolean) =>
  stored === 'dark' || (stored !== 'light' && systemDark)

const readStored = () => {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

const apply = (dark: boolean) => {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

export function useTheme() {
  const [dark, setDark] = useState(() => resolveDark(readStored(), matchMedia('(prefers-color-scheme: dark)').matches))

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (readStored()) return
      const next = resolveDark(null, media.matches)
      apply(next)
      setDark(next)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const toggle = () => {
    const next = !dark
    apply(next)
    setDark(next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'dark' : 'light')
    } catch {
      // Storage unavailable: theme still applies for this session.
    }
  }

  return { dark, toggle }
}
