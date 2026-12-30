import { useEffect } from "react";
import { api } from "@/api/client";

const EVERY_MS = 10 * 60_000;
const MAX_CALLS = 6;

/** Run the background work that is due (replies, deadlines, payments) until nothing is left. */
export async function wakeWatchers(): Promise<void> {
  for (let i = 0; i < MAX_CALLS; i++) {
    const { data } = await api.post<{ done?: boolean }>("/scheduled/watchers", undefined, { timeout: 300_000 });
    if (data?.done !== false) return;
  }
}

/** The deployed backend has no timer of its own: while staff have the console open, it keeps the
 *  watchers going. Each one runs only when due, so several open consoles do no harm. */
export function useWakeWatchers(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const run = () => { wakeWatchers().catch(() => { /* System Health shows a watcher that stopped */ }); };
    const first = window.setTimeout(run, 5_000);
    const timer = window.setInterval(run, EVERY_MS);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [enabled]);
}
