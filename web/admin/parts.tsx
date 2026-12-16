// Small pieces every administration panel uses.

export function Failed({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="state" role="alert">
      <p>{message}</p>
      <button type="button" className="btn btn-secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>Loading {what}</span>
    </div>
  );
}
