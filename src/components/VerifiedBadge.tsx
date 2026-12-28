export function VerifiedBadge({ className = "inline-block h-[18px] w-[18px] shrink-0" }: { className?: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      role="img"
      aria-label="Verified"
      title="Verified"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        fill="skyblue"
        d="M12 1.8l2.5 2 3.2-.3 1 3 3 1.2-1.2 3 1.2 3-3 1.2-1 3-3.2-.3-2.5 2-2.5-2-3.2.3-1-3-3-1.2L3.5 11 2.3 8l3-1.2 1-3 3.2.3z"
      />
      <path
        fill="white"
        d="M10.6 15.6l-3-3 1.4-1.4 1.6 1.6 4.4-4.4 1.4 1.4z"
      />
    </svg>
  );
}
