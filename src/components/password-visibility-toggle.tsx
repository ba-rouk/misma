import type { CSSProperties } from "react";

type PasswordVisibilityToggleProps = {
  visible: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
};

export function PasswordVisibilityToggle({
  visible,
  onToggle,
  label,
  className = "",
}: PasswordVisibilityToggleProps) {
  return (
    <button
      type="button"
      className={`misma-password-visibility-toggle ${className}`.trim()}
      onClick={onToggle}
      aria-label={visible ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={visible}
      title={visible ? `Hide ${label}` : `Show ${label}`}
    >
      <svg
        viewBox="0 0 24 24"
        width="19"
        height="19"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {visible ? (
          <>
            <path d="M3 3l18 18" />
            <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
            <path d="M9.9 5.2A11.6 11.6 0 0 1 12 5c5 0 8.7 4.1 10 7- .4.9-1.1 2-2.2 3.1" />
            <path d="M6.2 6.2C3.8 7.7 2.5 10 2 12c.8 2 2.7 4.4 6.1 5.7A11 11 0 0 0 12 18" />
          </>
        ) : (
          <>
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </>
        )}
      </svg>
    </button>
  );
}
