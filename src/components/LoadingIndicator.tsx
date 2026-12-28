export function LoadingIndicator({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid place-items-center py-8 text-sm text-muted-foreground" role="status" aria-label={label}>
      <span>{label}…</span>
    </div>
  );
}
