import { API_URL } from "./api";

/**
 * Anonymous usage counts (server: email_checker/usage.py): only a screen or action name,
 * never the domain, an account or a device id. Off in development.
 */
export function track(event: string) {
  if (__DEV__ || !API_URL) return;
  fetch(`${API_URL}/api/event`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event }) }).catch(() => {});
}

/** Tab route group -> the screen name the server allowlists. */
export const TAB_SCREEN: Record<string, string> = { "(analyze)": "scan", "(history)": "history", "(compare)": "compare", "(message)": "message", "(learn)": "learn" };
