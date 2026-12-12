import { Font } from '@react-pdf/renderer'

/**
 * Fonts of the PDF report.
 *
 * The report is set in Inter (SIL Open Font License, the TTFs live in
 * `./fonts`). This module only knows the *family*; where the four files come
 * from is the caller's business, because that differs by runtime:
 *
 * - the browser registers URLs of the app's own static assets
 *   (see `fontAssets.ts` and `client/loadReportFonts.ts`);
 * - Node (the render test) registers file paths.
 *
 * There is deliberately no fallback family. The built-in Helvetica has no
 * glyph for the narrow no-break space German figures use ("1.234 €"), so a
 * report that silently fell back would be wrong on every page; a font that
 * cannot be loaded is an error the caller reports and the user retries.
 */
export const SANS = 'Inter'

/** One source per weight the report uses: a URL in the browser, a path in Node. */
export interface ReportFontSources {
  regular: string
  medium: string
  semibold: string
  bold: string
}

let registered: ReportFontSources | null = null
let hyphenationDisabled = false

const sameSources = (a: ReportFontSources, b: ReportFontSources) =>
  a.regular === b.regular && a.medium === b.medium && a.semibold === b.semibold && a.bold === b.bold

/**
 * Registers the report family. Idempotent for the same sources; different
 * sources replace the earlier registration (react-pdf resolves the first
 * source it finds for a weight, so a stale one must not stay in the list).
 */
function registerFamily(sources: ReportFontSources): void {
  if (!hyphenationDisabled) {
    // Whole words only: hyphenated figures and names read badly in a report.
    Font.registerHyphenationCallback((word) => [word])
    hyphenationDisabled = true
  }
  if (registered && sameSources(registered, sources)) return

  const families = Font.getRegisteredFonts() as Record<string, unknown>
  delete families[SANS]
  Font.register({
    family: SANS,
    fonts: [
      { src: sources.regular, fontWeight: 400 },
      { src: sources.medium, fontWeight: 500 },
      { src: sources.semibold, fontWeight: 600 },
      { src: sources.bold, fontWeight: 700 },
    ],
  })
  registered = sources
}

/** Before the first render, make the two name weights available for width
 * measurement. The renderer reuses these same font objects for the pages. */
export async function registerReportFonts(sources: ReportFontSources): Promise<void> {
  registerFamily(sources)
  await Promise.all([400, 600].map((fontWeight) => Font.load({ fontFamily: SANS, fontWeight })))
}

function measuredWidth(text: string, size: number, weight: number): number {
  const font = Font.getFont({ fontFamily: SANS, fontWeight: weight }).data
  if (!font) return size * text.length
  return (font.layout(text).advanceWidth * size) / font.unitsPerEm
}

/** A single-line label in a running header or bar chart. A character
 * limit alone cannot account for the difference between WWW and iii. */
export function fitLabel(text: string, maxWidth: number, limit: number): string {
  const chars = Array.from(text)
  if (chars.length <= limit && measuredWidth(text, 7, 400) <= maxWidth) return text
  let length = Math.min(chars.length - 1, limit - 1)
  let label = ''
  do {
    label = chars.slice(0, length--).join('').trimEnd() + '…'
  } while (length > 0 && measuredWidth(label, 7, 400) > maxWidth)
  return label
}

/** The report disables automatic hyphenation to keep numbers intact.
 * Split only individual words that cannot fit even on their own line. */
export function wrapName(text: string, maxWidth: number, size: number, weight = 600): string {
  return text.replace(/\S+/gu, (word) => {
    if (
      word.length <= 1 ||
      word.length * size < maxWidth ||
      measuredWidth(word, size, weight) <= maxWidth
    ) {
      return word
    }
    const characters = Array.from(word)
    const at = Math.ceil(characters.length / 2)
    return [characters.slice(0, at), characters.slice(at)]
      .map((part) => wrapName(part.join(''), maxWidth, size, weight))
      .join('\n')
  })
}

/** True once `registerReportFonts` has run. */
export function reportFontsRegistered(): boolean {
  return registered !== null
}

/** Family name used by every style in the report. */
export function sansFamily(): string {
  return SANS
}
