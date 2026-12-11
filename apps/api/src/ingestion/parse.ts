export type DocPage = {
  title: string
  path: string
  markdown: string
}

const pageHeading = /^# (.+?) \((\/docs[^)]*)\)\s*$/gm

export function splitPages(full: string): DocPage[] {
  const matches = [...full.matchAll(pageHeading)]
  return matches.flatMap((match, index) => {
    const title = match[1]?.trim()
    const path = match[2]?.trim()
    if (!title || !path || match.index === undefined) return []
    const start = match.index + match[0].length
    const next = matches[index + 1]
    const end = next?.index ?? full.length
    return [{ title, path, markdown: full.slice(start, end).trim() }]
  })
}

export function stripComponents(markdown: string): string {
  return markdown.replace(/<\/?(CardGrid|Card|Callout)\b[^>]*>/g, "")
}

export function documentIdFromPath(path: string): string {
  if (path === "/docs") return "introduction"
  return path.replace(/^\/docs\//, "")
}

export function sourceUrlFor(origin: string, path: string): string {
  return `${origin.replace(/\/$/, "")}${path}`
}
