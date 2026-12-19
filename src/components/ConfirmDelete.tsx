import { useEffect, useRef, useState } from "react";

/**
 * Two-tap delete. The first tap arms it; the second (on the same spot) deletes.
 * Arming resets after a few seconds so a stray tap later can't delete anything.
 */
export function ConfirmDelete({ what, onConfirm, testId }: { what: string; onConfirm: () => void; testId?: string }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!armed) {
    return (
      <button
        type="button"
        className="text-btn danger"
        data-testid={testId}
        aria-label={`Delete ${what}`}
        onClick={() => {
          setArmed(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setArmed(false), 5000);
        }}
      >
        Delete
      </button>
    );
  }
  return (
    <span className="delete-confirm">
      <button type="button" className="text-btn" data-testid={testId ? `${testId}-cancel` : undefined} onClick={() => setArmed(false)}>
        Keep
      </button>
      <button
        type="button"
        className="text-btn danger armed"
        data-testid={testId ? `${testId}-confirm` : undefined}
        aria-label={`Really delete ${what}`}
        onClick={() => {
          window.clearTimeout(timer.current);
          onConfirm();
        }}
      >
        Delete
      </button>
    </span>
  );
}
