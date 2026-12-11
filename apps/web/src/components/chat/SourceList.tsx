import type { SourceCitation } from "../../lib/api"

export function SourceList({ sources }: { sources: SourceCitation[] }) {
  if (sources.length === 0) return null
  return (
    <details
      className="sources"
      onToggle={(event) => {
        if (event.currentTarget.open) {
          event.currentTarget.scrollIntoView({ block: "nearest" })
        }
      }}
    >
      <summary>Sources ({sources.length})</summary>
      <ul>
        {sources.map((source) => (
          <li key={`${source.chunkId}-${source.quote.slice(0, 24)}`}>
            <p className="source-title">{source.title}</p>
            {source.section ? <p className="source-section">{source.section}</p> : null}
            <blockquote>{source.quote}</blockquote>
            <a href={source.url} target="_blank" rel="noreferrer">
              Open the page
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}
