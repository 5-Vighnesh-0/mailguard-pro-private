import type { Grade, Severity } from "./types";

export type Tone = "pass" | "warn" | "fail" | "info" | "neutral" | "violet" | "pink";

export const toneClasses: Record<Tone, string> = {
  pass: "bg-pass/12 border-pass/30 text-pass",
  warn: "bg-warn/12 border-warn/30 text-warn",
  fail: "bg-fail/12 border-fail/30 text-fail-ink",
  info: "bg-sky/12 border-sky/30 text-sky",
  neutral: "bg-white/5 border-white/10 text-ink-dim",
  violet: "bg-violet/15 border-violet/35 text-violet-soft",
  pink: "bg-pink/12 border-pink/30 text-pink-soft",
};

export const toneText: Record<Tone, string> = {
  pass: "text-pass",
  warn: "text-warn",
  fail: "text-fail-ink",
  info: "text-sky",
  neutral: "text-ink-dim",
  violet: "text-violet-soft",
  pink: "text-pink-soft",
};

export const toneHex: Record<Tone, string> = {
  pass: "#3fb950",
  warn: "#f59e0b",
  fail: "#f85149",
  info: "#58a6ff",
  neutral: "#918fa1",
  violet: "#8781ff",
  pink: "#f472b6",
};

export const severityTone: Record<Severity, Tone> = {
  critical: "fail",
  high: "fail",
  medium: "warn",
  low: "info",
};

export function gradeTone(grade: Grade | string): Tone {
  switch (grade) {
    case "A":
      return "pass";
    case "B":
      return "info";
    case "C":
      return "violet";
    case "D":
      return "warn";
    case "?":
      return "neutral";
    default:
      return "fail";
  }
}

export function scoreTone(pct: number): Tone {
  if (pct >= 85) return "pass";
  if (pct >= 60) return "info";
  if (pct > 0) return "warn";
  return "fail";
}

export function gradeFor(score: number): Grade {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export function postureLabel(grade: Grade): { label: string; blurb: string } {
  switch (grade) {
    case "?":
      return { label: "Grade unknown", blurb: "A check couldn't be completed, so no grade is given. Rescan for a complete result." };
    case "A":
      return { label: "Strong protection", blurb: "Enforced policies across the core protocols. Keep monitoring reports." };
    case "B":
      return { label: "Good protection", blurb: "Core protocols are in place. A few hardening steps remain." };
    case "C":
      return { label: "Moderate protection", blurb: "The basics exist, but gaps leave room for spoofing or delivery problems." };
    case "D":
      return { label: "Needs attention", blurb: "Important protections are missing or only partly enforced." };
    default:
      return { label: "At risk", blurb: "Your domain can likely be spoofed. Start with the priority fixes below." };
  }
}

export function dmarcTone(policy: string | null | undefined): Tone {
  if (policy === "reject") return "pass";
  if (policy === "quarantine") return "warn";
  return "fail";
}

export function timeAgo(unixSeconds: number): string {
  const diff = Math.max(0, Date.now() / 1000 - unixSeconds);
  if (diff < 45) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  return `${Math.round(diff / 86400)}d ago`;
}

export function downloadFile(filename: string, content: string, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCsv(rows: (string | number | boolean | null | undefined)[][]): string {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const s = v === null || v === undefined ? "" : String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function initials(domain: string): string {
  return domain.replace(/^www\./, "").slice(0, 2).toUpperCase();
}
