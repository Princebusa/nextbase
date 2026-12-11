import type { SourceCitation } from "../../lib/api"

type SourceLink = { url: string; label: string; page: string }

// One button per documentation heading. Several passages from the same heading become one button.
function uniqueHeadings(sources: SourceCitation[]): SourceLink[] {
  const seen = new Set<string>()
  const links: SourceLink[] = []
  for (const source of sources) {
    if (seen.has(source.url)) continue
    seen.add(source.url)
    links.push({ url: source.url, label: source.section || source.title, page: source.title })
  }
  return links
}

function DocumentIcon() {
  return (
    <svg
      className="source-icon"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </svg>
  )
}

export function SourceList({ sources }: { sources: SourceCitation[] }) {
  const links = uniqueHeadings(sources)
  if (links.length === 0) return null

  return (
    <nav className="sources" aria-label="Sources">
      <span className="sources-label">Sources</span>
      <ul>
        {links.map((link) => (
          <li key={link.url}>
            <a
              className="source-button"
              href={link.url}
              target="_blank"
              rel="noreferrer"
              title={link.page === link.label ? link.label : `${link.page} › ${link.label}`}
            >
              <DocumentIcon />
              <span>{link.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
