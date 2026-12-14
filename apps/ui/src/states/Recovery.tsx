export function Recovery({ message = "Mimo needs a tiny moment.", onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <main className="stage recovery" role="status">
      <div className="recovery-star" aria-hidden="true">★</div>
      <h1>{message}</h1>
      {onRetry ? <button className="primary" onClick={onRetry}>Try again</button> : <p>We’ll be ready to play soon.</p>}
    </main>
  );
}
