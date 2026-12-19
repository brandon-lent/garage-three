import { useEffect } from "react";

type Sentinel = { released: boolean; release: () => Promise<void> };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } };

/**
 * Screen Wake Lock (Safari 16.4+, and Home Screen apps on recent iOS). The lock is
 * dropped by the OS whenever the page is hidden, so it is re-requested on return.
 * Silently does nothing where unsupported.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const nav = typeof navigator !== "undefined" ? (navigator as WakeLockNavigator) : undefined;
    if (!active || !nav?.wakeLock) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      if (sentinel && !sentinel.released) return;
      try {
        const next = await nav.wakeLock!.request("screen");
        if (cancelled) void next.release().catch(() => {});
        else sentinel = next;
      } catch {
        // Denied (low power mode, not visible). Try again on the next visibility change.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => {});
    };
  }, [active]);
}
