import { TURNSTILE_FAILED, turnstileToken } from "./turnstile";
import type { BenchmarkData, DmarcReportSummary, EmailVerdict, MonitorStatus, PropagationResult, ReportInbox, ScanReport } from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Headers for an endpoint behind the bot check: a fresh Turnstile token when it's on. */
async function botCheck(): Promise<Record<string, string>> {
  try {
    const token = await turnstileToken();
    return token ? { "X-Turnstile-Token": token } : {};
  } catch {
    throw new ApiError(TURNSTILE_FAILED, 403);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      // FormData bodies set their own multipart Content-Type
      headers: { ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }), Accept: "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError("Network error: the MailGuard API is unreachable.", 0);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const msg = (body as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  if (body === null || typeof body !== "object") {
    throw new ApiError("The server sent an unexpected response. Please try again.", res.status);
  }
  return body as T;
}

export const api = {
  scan: async (domain: string, fresh = false, selectors: string[] = []) =>
    request<ScanReport>("/api/scan", { method: "POST", headers: await botCheck(), body: JSON.stringify({ domain, fresh, selectors }) }),
  propagation: (domain: string, record: string, selector = "") =>
    request<PropagationResult>(
      `/api/propagation?${new URLSearchParams({ domain, record, ...(selector ? { selector } : {}) })}`,
    ),
  feedback: (body: { domain: string; check: string; note: string; score: number; grade: string }) =>
    request<{ status: string; message: string }>("/api/feedback", { method: "POST", body: JSON.stringify({ ...body, source: "web" }) }),
  analyzeEmail: async (raw_email: string) =>
    request<EmailVerdict>("/api/analyze-email", { method: "POST", headers: await botCheck(), body: JSON.stringify({ raw_email }) }),
  dmarcReport: async (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<DmarcReportSummary>("/api/dmarc-report", { method: "POST", headers: await botCheck(), body });
  },
  benchmark: () => request<BenchmarkData>("/api/benchmark"),
  reportInboxCreate: (domain: string, email: string) =>
    request<{ status: string; message: string }>("/api/report-inboxes", { method: "POST", body: JSON.stringify({ domain, email }) }),
  reportInbox: (token: string) => request<ReportInbox>(`/api/report-inboxes/${encodeURIComponent(token)}`),
  reportInboxUpload: (token: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<{ stored: boolean; duplicate: boolean }>(`/api/report-inboxes/${encodeURIComponent(token)}/reports`, { method: "POST", body });
  },
  reportInboxDelete: (token: string) => request<{ status: string }>(`/api/report-inboxes/${encodeURIComponent(token)}`, { method: "DELETE" }),
  monitorSubscribe: (domain: string, email: string) =>
    request<{ status: string; message: string }>("/api/monitor", { method: "POST", body: JSON.stringify({ domain, email }) }),
  monitorStatus: (token: string) => request<MonitorStatus>(`/api/monitor/${encodeURIComponent(token)}`),
  monitorConfirm: (token: string) => request<MonitorStatus>(`/api/monitor/${encodeURIComponent(token)}/confirm`, { method: "POST" }),
  monitorDelete: (token: string) => request<{ status: string }>(`/api/monitor/${encodeURIComponent(token)}`, { method: "DELETE" }),
};

/** Normalize user input like "https://www.Example.com/path" → "example.com". */
export function normalizeDomain(input: string): string {
  let d = input.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, "");
  d = d.split(/[/?#]/)[0];
  if (d.includes("@")) d = d.split("@").pop() ?? d;
  d = d.replace(/:\d+$/, "").replace(/\.$/, "");
  // Mail is almost never configured on www., and scanning it would report a
  // missing SPF/MX for a domain that's actually fine.
  if (d.startsWith("www.") && d.split(".").length > 2) d = d.slice(4);
  return d;
}

export function looksLikeDomain(d: string): boolean {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d);
}
