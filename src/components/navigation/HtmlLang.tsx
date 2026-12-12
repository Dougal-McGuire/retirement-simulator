'use client'

import { useLayoutEffect } from 'react'
import { useHydrated } from '@/lib/hooks/useHydrated'

/**
 * Sets `<html lang>` to the page's locale. The root layout renders above the
 * `[locale]` segment and cannot know it, so German pages were announced (and
 * hyphenated) as English. The inline script applies it before first paint;
 * the effect covers client-side switches between locales, where a script
 * rendered by React does not run. `<html>` carries suppressHydrationWarning.
 */
export function HtmlLang({ locale }: { locale: string }) {
  const hydrated = useHydrated()
  useLayoutEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  // Only the initial document needs a script. React cannot execute a
  // script inserted later during a language change.
  if (hydrated) return null
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `document.documentElement.lang=${JSON.stringify(locale)}`,
      }}
    />
  )
}
