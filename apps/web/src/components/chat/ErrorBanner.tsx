export function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <p>{message}</p>
      <button type="button" className="text-button" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}
