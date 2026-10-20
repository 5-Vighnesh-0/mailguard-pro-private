import type { EmailVerdict, HistoryPoint, PropagationResult, ScanReport } from "./types";

// Set EXPO_PUBLIC_API_URL (mobile/.env) to the deployed backend, e.g.
// https://mailguard.example.com. On an Android emulator the host machine is
// 10.0.2.2; on a real phone use your computer's LAN IP.
// Release builds must be given the server address (EAS environment variable); only dev falls back to localhost
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? "http://localhost:5002" : "")).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

// account.ts registers this so a 401 on a signed-in call signs the app out
let onUnauthorized: ((authorization: string) => void) | null = null;
export const setOnUnauthorized = (fn: (authorization: string) => void) => (onUnauthorized = fn);

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 45000): Promise<T> {
  if (!API_URL) throw new ApiError("This build has no server address. Set EXPO_PUBLIC_API_URL for the build.", 0);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(`Can't reach the MailGuard server at ${API_URL}. Check your connection and try again.`, 0);
  } finally {
    clearTimeout(timer);
  }
  const body = await res.json().catch(() => null);
  const authorization = new Headers(init.headers).get("Authorization");
  if (res.status === 401 && authorization) onUnauthorized?.(authorization);
  if (!res.ok) throw new ApiError(body?.error ?? `Request failed (${res.status}).`, res.status);
  if (body === null || typeof body !== "object") throw new ApiError("The server sent an unexpected response. Please try again.", res.status);
  return body as T;
}

export interface Account {
  email: string;
  verified?: boolean;
  name?: string | null;
  created_at?: number;
  /** "password" plus any linked providers ("apple", "github", "google") */
  methods?: string[];
  /** domains in the synced history */
  scans?: number;
}
export interface SavedScan {
  domain: string;
  score: number;
  grade: string;
  scanned_at: number;
}
type Session = { token: string; user: Account };
const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

export const api = {
  propagation: (domain: string, record: string) =>
    request<PropagationResult>(`/api/propagation?${new URLSearchParams({ domain, record })}`, {}, 20000),
  signUp: (email: string, password: string) => request<Session>("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password }) }),
  signIn: (email: string, password: string) => request<Session>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  providers: () => request<{ providers: string[] }>("/api/auth/providers", {}, 8000),
  oauthFinish: (code: string, verifier: string) => request<Session>("/api/auth/oauth/finish", { method: "POST", body: JSON.stringify({ code, verifier }) }),
  apple: (identity_token: string) => request<Session>("/api/auth/apple", { method: "POST", body: JSON.stringify({ identity_token }) }),
  forgotPassword: (email: string) => request<{ message: string }>("/api/auth/forgot", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (email: string, code: string, password: string) => request<Session>("/api/auth/reset", { method: "POST", body: JSON.stringify({ email, code, password }) }),
  sendVerification: (token: string) => request<unknown>("/api/auth/verify/send", { method: "POST", ...bearer(token) }),
  verifyEmail: (token: string, code: string) => request<{ user: Account }>("/api/auth/verify", { method: "POST", body: JSON.stringify({ code }), ...bearer(token) }),
  updateProfile: (token: string, name: string) => request<{ user: Account }>("/api/auth/me", { method: "PATCH", body: JSON.stringify({ name }), ...bearer(token) }),
  changePassword: (token: string, current: string, next: string) =>
    request<{ user: Account }>("/api/auth/password", { method: "POST", body: JSON.stringify({ current, new: next }), ...bearer(token) }),
  signOut: (token: string) => request<unknown>("/api/auth/logout", { method: "POST", ...bearer(token) }),
  me: (token: string) => request<{ user: Account }>("/api/auth/me", bearer(token)),
  deleteAccount: (token: string) => request<unknown>("/api/auth/me", { method: "DELETE", ...bearer(token) }),
  savedScans: (token: string) => request<{ scans: SavedScan[] }>("/api/me/scans", bearer(token)),
  saveScan: (token: string, scan: SavedScan) => request<unknown>("/api/me/scans", { method: "POST", body: JSON.stringify(scan), ...bearer(token) }),
  forgetScan: (token: string, domain: string) => request<unknown>(`/api/me/scans/${encodeURIComponent(domain)}`, { method: "DELETE", ...bearer(token) }),
  scan: (domain: string, fresh = false) =>
    request<ScanReport>("/api/scan", { method: "POST", body: JSON.stringify({ domain, fresh }) }),
  history: (domain: string) =>
    request<{ domain: string; scans: HistoryPoint[] }>(`/api/history/${encodeURIComponent(domain)}`),
  monitor: (domain: string, email: string) =>
    request<{ status: string; message: string }>("/api/monitor", { method: "POST", body: JSON.stringify({ domain, email }) }),
  feedback: (body: { domain: string; check: string; note: string; score: number; grade: string }) =>
    request<{ status: string; message: string }>("/api/feedback", { method: "POST", body: JSON.stringify({ ...body, source: "app" }) }),
  analyzeEmail: (raw_email: string) =>
    request<EmailVerdict>("/api/analyze-email", { method: "POST", body: JSON.stringify({ raw_email }) }),
};

/** Same rules as the server (validators.py) closely enough to catch typos before a request. */
export function cleanDomain(input: string): string | null {
  let d = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^.*@/, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
  // Mail is almost never configured on www. (matches the website)
  if (d.startsWith("www.") && d.split(".").length > 2) d = d.slice(4);
  return /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d) ? d : null;
}
