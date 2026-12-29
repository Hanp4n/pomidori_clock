/** Plain-text helpers for the release notes GitHub generates for each release. */

/**
 * Turns the Markdown in a GitHub release body into compact plain text for the
 * updater dialog, which does not ship a Markdown renderer.
 */
export function formatReleaseNotes(markdown?: string | null): string {
  if (!markdown) return ''
  const lines = markdown
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(raw => {
      let line = raw.trimEnd()
      // Headings lose their hashes; bullets become a real bullet glyph.
      line = line.replace(/^\s{0,3}#{1,6}\s+/, '')
      line = line.replace(/^(\s*)[-*+]\s+/, '$1• ')
      // [label](url) and ![alt](url) keep their text; GitHub appends the URL
      // for issue/PR links only in its own renderer, not in the API body.
      line = line.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      line = line.replace(/(\*\*|__)(.*?)\1/g, '$2')
      line = line.replace(/`([^`]+)`/g, '$1')
      return line.trim()
    })
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Formats the RFC 3339 `pub_date` from the update manifest for display. */
export function formatUpdateDate(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}
