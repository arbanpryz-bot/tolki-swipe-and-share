export function LoadingIndicator({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid place-items-center py-8" role="status" aria-label={label}>
      <div className="tolki-loader" aria-hidden="true" />
      <span className="sr-only">{label}…</span>
    </div>
  );
}
