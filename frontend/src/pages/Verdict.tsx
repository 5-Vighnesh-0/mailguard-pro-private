import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { AlertTriangle, Braces, ChevronRight, Copy, FileSearch, FileWarning, Globe, Link2Off, PlusCircle, ShieldAlert, ShieldCheck, Terminal, UserX } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import PageHero from "../components/PageHero";
import { Badge, Bar, Card, CopyButton, DoneIcon, Reveal, RiseText, Typewriter, useFlash, useToast } from "../components/ui";
import heroPhoto from "../assets/pages/message.webp";
import { looksLikeDomain } from "../lib/api";
import { magnetic } from "../lib/stringTune";
import { copyText, downloadFile, severityTone, toneHex, toneText, type Tone } from "../lib/format";
import type { EmailVerdict, Severity } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";

const EASE = [0.16, 1, 0.3, 1] as const;

const VERDICTS: Record<EmailVerdict["verdict"], { title: string; tone: Tone; posture: string; action: string; blurb: string }> = {
  "LIKELY SPAM": {
    title: "Likely phishing or spam",
    tone: "fail",
    posture: "High risk",
    action: "Don't click links or reply. Report it to your security team and delete it.",
    blurb: "Several strong warning signs showed up together: failed authentication, coercive language or disguised links.",
  },
  SUSPICIOUS: {
    title: "Suspicious message",
    tone: "pink",
    posture: "Elevated risk",
    action: "Verify the sender through another channel before acting on this message.",
    blurb: "Some warning signs are present. It may be legitimate, but it shows patterns common in social-engineering attempts.",
  },
  CAUTION: {
    title: "Proceed with caution",
    tone: "warn",
    posture: "Moderate risk",
    action: "Double-check links and the sender address before interacting.",
    blurb: "A few minor signals were found. Most likely fine, but worth a second look.",
  },
  "LIKELY GENUINE": {
    title: "Likely genuine",
    tone: "pass",
    posture: "Low risk",
    action: "No action needed. Normal care applies.",
    blurb: "Authentication passed and no suspicious content patterns were detected.",
  },
};

type AuthState = { result: string | null; tone: Tone; label: string };

function authState(result: string | null): AuthState {
  if (!result) return { result: null, tone: "neutral", label: "No result" };
  if (result === "pass") return { result, tone: "pass", label: "Pass" };
  if (result === "softfail" || result === "neutral") return { result, tone: "warn", label: result };
  if (result === "none") return { result, tone: "neutral", label: "None" };
  return { result, tone: "fail", label: result };
}

const AUTH_INFO = {
  spf: { name: "SPF", rfc: "RFC 7208", none: "No SPF result in Authentication-Results or Received-SPF. The sending server couldn't be checked against the domain's allowed senders." },
  dkim: { name: "DKIM", rfc: "RFC 6376", none: "No DKIM verification result. The message's integrity and signing domain can't be confirmed." },
  dmarc: { name: "DMARC", rfc: "RFC 7489", none: "No DMARC result. We can't tell whether the visible From domain was aligned with an authenticated domain." },
};

function domainOf(addr: string): string {
  const m = addr.match(/@([^\s>]+)/);
  return (m?.[1] ?? "").toLowerCase().replace(/[>"']/g, "");
}

type Signal = { icon: typeof AlertTriangle; title: string; severity: Severity | "note"; body: string; detail?: string; points: string; contribution: number };

const SIGNAL_ICONS: Record<string, typeof AlertTriangle> = {
  url_shortener: Link2Off,
  link_text_mismatch: Link2Off,
  ip_url: Link2Off,
  suspicious_tld: Globe,
  lookalike_url: Globe,
  punycode_url: Globe,
  lookalike_sender: UserX,
  punycode_sender: UserX,
  display_name_spoof: UserX,
  sender_unrecognized: UserX,
  forged_auth_results: ShieldAlert,
  auth_failed: ShieldAlert,
  credential_form: ShieldAlert,
  double_extension: FileWarning,
  risky_attachment: FileWarning,
};

function buildSignals(v: EmailVerdict): Signal[] {
  // Scored signals come from the server with their exact contribution
  const out: Signal[] = (v.signals ?? []).map((s) => ({
    icon: SIGNAL_ICONS[s.id] ?? AlertTriangle,
    title: s.title,
    severity: s.severity,
    body: s.detail,
    detail: s.evidence || undefined,
    points: `+${s.contribution}`,
    contribution: s.contribution,
  }));
  const fromD = domainOf(v.parsed.from);
  const rpD = domainOf(v.parsed.return_path);
  if (fromD && rpD && fromD !== rpD)
    out.push({ icon: FileSearch, title: "Envelope sender differs from From", severity: "note", body: `Return-Path uses ${rpD} while From shows ${fromD}. This is normal for newsletters and ESPs, but it's also how spoofers bypass SPF.`, points: "not scored", contribution: 0 });
  return out;
}

const sevOrder = { critical: 0, high: 1, medium: 2, low: 3, note: 4 };

const TRUST_NOTE: Record<EmailVerdict["auth_details"]["trust"], { tone: Tone; text: string }> = {
  trusted: { tone: "pass", text: "Results from the receiving server" },
  unverified: { tone: "warn", text: "Couldn't confirm who added these results" },
  none: { tone: "neutral", text: "No receiver authentication results" },
};

const RING = { size: 180, stroke: 13 };

/** Ring sweep + number count together; colour drifts green -> amber -> the final tone as it climbs. */
function RiskDial({ score, tone, calm }: { score: number; tone: Tone; calm: boolean | null }) {
  const r = (RING.size - RING.stroke) / 2;
  const c = 2 * Math.PI * r;
  const mv = useMotionValue(calm ? score : 0);
  useEffect(() => {
    if (calm) return mv.set(score);
    const ctl = animate(mv, score, { duration: 1.4, ease: EASE, delay: 0.15 });
    return () => ctl.stop();
  }, [score, calm, mv]);
  const end = Math.max(score, 2);
  const color = useTransform(mv, [0, end / 2, end], [toneHex.pass, toneHex.warn, toneHex[tone]]);
  const offset = useTransform(mv, (v) => c * (1 - Math.max(0, Math.min(100, v)) / 100));
  const text = useTransform(mv, (v) => Math.round(v).toString());
  return (
    <div className="relative grid place-items-center" style={{ width: RING.size, height: RING.size }}>
      <div className="absolute inset-6 rounded-full blur-3xl" style={{ background: `${toneHex[tone]}2e` }} />
      {/* the verdict lands: one shockwave from the dial as the count finishes */}
      {!calm && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full border-2"
          style={{ borderColor: toneHex[tone] }}
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: [0.8, 1.55], opacity: [0.8, 0] }}
          transition={{ duration: 0.9, delay: 1.5, ease: EASE }}
        />
      )}
      <svg width={RING.size} height={RING.size} className="-rotate-90">
        <circle cx={RING.size / 2} cy={RING.size / 2} r={r} stroke="rgb(255 255 255 / 0.06)" strokeWidth={RING.stroke} fill="none" />
        <motion.circle data-testid="risk-ring" cx={RING.size / 2} cy={RING.size / 2} r={r} strokeWidth={RING.stroke} strokeLinecap="round" fill="none" strokeDasharray={c} style={{ stroke: color, strokeDashoffset: offset }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <motion.span data-testid="risk-score" className="font-display text-[52px] font-extrabold leading-none tracking-[-0.04em]" style={{ color }}>{text}</motion.span>
          <div className="label-tech text-pink-soft">/ 100 risk</div>
        </div>
      </div>
    </div>
  );
}

export default function Verdict() {
  const { state } = useLocation() as { state: { result?: EmailVerdict } | null };
  const navigate = useNavigate();
  const push = useToast();
  const [copied, flashCopied] = useFlash();
  const [exported, flashExported] = useFlash();
  const [saved, flashSaved] = useFlash();
  const v = state?.result;
  const calm = useReducedMotion();
  const titleRef = useRef<HTMLHeadingElement>(null);
  usePageTitle("Message verdict");

  const signals = useMemo(() => (v ? buildSignals(v).sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]) : []), [v]);
  const rawTotal = useMemo(() => (v?.signals ?? []).reduce((sum, s) => sum + s.contribution, 0), [v]);

  const maxPts = Math.max(1, ...signals.map((s) => s.contribution));

  if (!v) return <Navigate to="/message" replace />;

  const meta = VERDICTS[v.verdict] ?? VERDICTS.CAUTION; // a verdict the backend adds later
  const risk = Math.round(v.spam_score);
  const p = v.parsed;
  const ad = v.auth_details;
  const auth = {
    spf: authState(ad?.spf ?? null),
    dkim: authState(ad?.dkim ?? null),
    dmarc: authState(ad?.dmarc ?? null),
  };
  const trust = TRUST_NOTE[ad?.trust ?? "none"];
  const fromD = domainOf(p.from);
  const rpD = domainOf(p.return_path);
  const rtD = domainOf(p.reply_to);
  const scanTarget = looksLikeDomain(v.sender_domain) ? v.sender_domain : null;

  const summary = [
    `MailGuard verdict: ${meta.title} (risk ${risk}/100)`,
    `From: ${p.from || "—"}`,
    `Subject: ${p.subject || "—"}`,
    `SPF: ${auth.spf.label} · DKIM: ${auth.dkim.label} · DMARC: ${auth.dmarc.label}`,
    ...signals.map((s) => `- ${s.title}`),
    `Recommended: ${meta.action}`,
  ].join("\n");

  const headerRows: { k: string; v: string; flag?: { tone: Tone; text: string } }[] = [
    { k: "From", v: p.from },
    { k: "Reply-To", v: p.reply_to, flag: fromD && rtD && fromD !== rtD ? { tone: "warn" as Tone, text: "Different domain" } : undefined },
    { k: "To", v: p.to },
    { k: "Return-Path", v: p.return_path, flag: fromD && rpD && fromD !== rpD ? { tone: "fail" as Tone, text: "From ≠ Return-Path" } : undefined },
    { k: "Subject", v: p.subject },
    { k: "Date", v: p.date },
    { k: "Message-ID", v: p.message_id },
  ].filter((r) => r.v);

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      <PageHero photo={heroPhoto} position="75% 50%" opacity={0.35}>
      {/* Breadcrumb bar */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-3 label-tech">
          <Link to="/message" className="text-ink-muted hover:text-white">
            Message check
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-ink-dim" />
          <span className="text-violet-soft">Verdict</span>
          <span className="hidden h-4 w-px bg-white/10 sm:block" />
          <Badge tone="neutral">RFC 5322 headers</Badge>
          <Badge tone="violet" dot>
            {v.latency_ms} ms
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary h-9 px-3.5 text-[13px]" onClick={() => navigate("/message")}>
            <PlusCircle className="h-4 w-4" /> Check another
          </button>
          <button
            className="btn btn-secondary h-9 px-3.5 text-[13px]"
            onClick={async () => {
              if (await copyText(summary)) {
                flashCopied();
                push("Summary copied");
              }
            }}
          >
            <DoneIcon done={copied}>
              <Copy className="h-4 w-4" />
            </DoneIcon>{" "}
            Copy summary
          </button>
          <button className="btn btn-secondary h-9 px-3.5 text-[13px]" onClick={() => (downloadFile("mailguard-verdict.json", JSON.stringify(v, null, 2)), flashExported())}>
            <DoneIcon done={exported}>
              <Braces className="h-4 w-4" />
            </DoneIcon>{" "}
            Export JSON
          </button>
        </div>
      </div>

      {/* Verdict hero */}
      <motion.div initial={{ opacity: 0, y: 36, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 120, damping: 18 }}>
        <Card className="relative mt-6 overflow-hidden p-6 sm:p-10">
          <div className={`pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full blur-3xl ${meta.tone === "pass" ? "bg-pass/10" : meta.tone === "fail" ? "bg-fail/15" : "bg-pink/12"}`} />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <div className="flex flex-wrap gap-2">
                {/* High risk pulses twice, then rests */}
                <motion.span
                  data-testid="verdict-badge"
                  animate={meta.tone === "fail" && !calm ? { scale: [1, 1.15, 1, 1.15, 1] } : undefined}
                  transition={{ duration: 1.6, delay: 1, ease: "easeInOut" }}
                >
                  <Badge tone={meta.tone} dot>
                    {meta.posture}
                  </Badge>
                </motion.span>
                <Badge tone="neutral">Score {risk}/100</Badge>
              </div>
              {/* High risk: one quick RGB-split jolt after the letters land, then back to clean text */}
              <motion.h1
                data-testid="verdict-title"
                onAnimationComplete={(d) => { if (d && meta.tone === "fail" && !calm) titleRef.current?.setAttribute("data-glitched", "true"); }}
                ref={titleRef}
                animate={meta.tone === "fail" && !calm ? { textShadow: ["0 0 0 rgba(255,0,255,0), 0 0 0 rgba(0,255,255,0)", "4px 0 0 rgba(255,0,255,1), -4px 0 0 rgba(0,255,255,1)", "-3px 0 0 rgba(255,0,255,1), 3px 0 0 rgba(0,255,255,1)", "0 0 0 rgba(255,0,255,0), 0 0 0 rgba(0,255,255,0)"], x: [0, 3, -3, 0] } : undefined}
                transition={{ duration: 0.36, delay: 1.1, times: [0, 0.35, 0.7, 1], ease: "linear" }}
                className="split-rise display-wide mt-5 font-display text-[clamp(2.1rem,1.3rem+2.4vw,3.6rem)] font-extrabold leading-[1] tracking-[-0.03em] text-white"
              >
                <RiseText text={meta.title} by="char" flip />
              </motion.h1>
              <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-muted">{meta.blurb}</p>
              <p className="mt-2 max-w-2xl text-[12.5px] text-ink-dim" data-testid="verdict-unevaluated">
                Advisory only: this check was evaluated on a 2002–2005 spam corpus, not on modern mail.
              </p>
              <div className="mt-6 inline-flex max-w-full items-start gap-2 rounded-xl border border-white/[0.06] bg-black/30 px-4 py-3 text-[13.5px]">
                <ShieldCheck className={`mt-0.5 h-4 w-4 shrink-0 ${toneText[meta.tone]}`} />
                <span>
                  <span className={`font-semibold ${toneText[meta.tone]}`}>What to do: </span>
                  <span className="text-ink">{meta.action}</span>
                </span>
              </div>
            </div>
            <div className="glass mx-auto rounded-3xl p-6">
              <RiskDial score={risk} tone={meta.tone} calm={calm} />
              <div className="mt-4 flex justify-between gap-4 label-tech">
                <span className="text-sky-soft">Safe 0</span>
                <span className="text-warn">40</span>
                <span className="text-pink-soft">Spam 60+</span>
              </div>
            </div>
          </div>
        </Card>
      </motion.div>
      </PageHero>

      {/* Where the authentication results came from */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Badge tone={trust.tone} dot>
          {trust.text}
        </Badge>
        {ad?.authserv_id && <span className="font-mono text-[12px] text-ink-dim">authserv-id: {ad.authserv_id}</span>}
        {ad?.forged_headers ? (
          <span className="flex items-center gap-1.5 rounded-lg border border-fail/35 bg-fail/10 px-3 py-1 text-[12.5px] text-fail-ink">
            <ShieldAlert className="h-3.5 w-3.5" /> {ad.forged_headers} forged Authentication-Results header ignored
          </span>
        ) : null}
      </div>

      {/* Auth cards */}
      <div className="mt-4 grid gap-5 [perspective:1200px] md:grid-cols-3">
        {(["spf", "dkim", "dmarc"] as const).map((k, i) => {
          const a = auth[k];
          const info = AUTH_INFO[k];
          return (
            <motion.div
              key={k}
              data-testid="auth-card"
              initial={{ opacity: 0, rotateY: 90 }}
              animate={{ opacity: 1, rotateY: 0 }}
              style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
              transition={{ duration: 0.8, ease: EASE, delay: 0.3 + i * 0.12 }}
            >
              <Card hover className="flex h-full flex-col rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <span className="font-display text-lg font-semibold text-white">{info.name}</span>
                  {/* Stamped on just after the card finishes flipping */}
                  <motion.span
                    data-testid="auth-stamp"
                    className="inline-block"
                    initial={calm ? false : { opacity: 0, scale: 2.4, rotate: -14 }}
                    animate={{ opacity: 1, scale: 1, rotate: -3 }}
                    transition={{ type: "spring", stiffness: 500, damping: 14, delay: 1.0 + i * 0.12 }}
                  >
                    <Badge tone={a.tone} dot>
                      {a.label}
                    </Badge>
                  </motion.span>
                </div>
                <p className="mt-3 label-tech text-ink-dim">{a.result ? `${k}=${a.result}` : "Header not present"}</p>
                <p className="mt-2 flex-1 text-[13.5px] leading-relaxed text-ink-muted">
                  {a.result === "pass"
                    ? `The receiving server verified ${info.name} for this message.`
                    : a.result
                      ? `The receiving server reported ${info.name} as "${a.result}". Treat the sender identity as unverified.`
                      : info.none}
                </p>
                <div className="mt-4 flex justify-between border-t border-white/[0.06] pt-3 label-tech text-ink-dim">
                  <span>{info.rfc}</span>
                  <span className={toneText[a.tone]}>{a.result === "pass" ? "Verified" : a.result ? "Failed" : "Untested"}</span>
                </div>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Signals */}
      <section className="mt-14">
        <Reveal>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex flex-wrap items-center gap-3 font-display text-[28px] font-semibold tracking-tight text-white">
              Why we flagged this <Badge tone="pink">{signals.length} signals</Badge>
            </h2>
            <span className="label-tech text-ink-dim">
              {rawTotal > 100 ? `Signals add up to ${Math.round(rawTotal)}; score capped at 100` : "Points = contribution to the score"}
            </span>
          </div>
        </Reveal>
        {signals.length === 0 ? (
          <Card className="flex items-center gap-3 rounded-2xl p-6 text-pass">
            <ShieldCheck className="h-5 w-5" /> No warning signs detected.
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {signals.map((s, i) => {
              const Icon = s.icon;
              const tone: Tone = s.severity === "note" ? "neutral" : severityTone[s.severity];
              const iconCls = tone === "fail" ? "bg-fail/15 text-fail-ink" : tone === "warn" ? "bg-warn/15 text-warn" : tone === "info" ? "bg-sky/15 text-sky" : "bg-white/[0.06] text-ink-muted";
              return (
                <motion.div key={i} initial={{ opacity: 0, x: -36 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, ease: EASE, delay: Math.min(i, 6) * 0.08 }}>
                  <Card hover className="flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-start">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${iconCls}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-[16px] font-semibold text-white">{s.title}</h3>
                        <Badge tone={tone}>{s.severity === "note" ? "note" : `${s.severity} severity`}</Badge>
                      </div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">{s.body}</p>
                      {s.detail && (
                        <div className="mt-3 flex items-center gap-2 overflow-hidden rounded-lg bg-black/40 px-3 py-2 font-mono text-[12.5px]">
                          <span className="text-pink-soft">↳</span>
                          <span className="truncate text-sky-soft">{s.detail.replace(/^https?:\/\//, (m) => m.replace("http", "hxxp"))}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2 sm:w-24">
                      <span className="rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-ink-dim">{s.points}</span>
                      {s.contribution > 0 && <Bar pct={(s.contribution / maxPts) * 100} tone={tone} delay={0.7 + Math.min(i, 6) * 0.08} />}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>

      {/* Parsed headers */}
      <Reveal className="mt-14">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.05] p-6">
            <div className="flex items-center gap-3">
              <Terminal className="h-5 w-5 text-violet-soft" />
              <div>
                <h2 className="font-display text-xl font-semibold text-white">Parsed message headers</h2>
                <p className="text-[12.5px] text-ink-dim">The key envelope and identity headers, cleaned up</p>
              </div>
            </div>
            <CopyButton text={headerRows.map((r) => `${r.k}: ${r.v}`).join("\n")} label="Copy headers" className="border border-white/10" />
          </div>
          <div className="flex flex-col gap-2 p-4 sm:p-6">
            {headerRows.map((r) => (
              <div
                key={r.k}
                className={`grid gap-1 rounded-lg px-4 py-3 font-mono text-[13px] sm:grid-cols-[180px_1fr] sm:gap-4 ${r.flag?.tone === "fail" ? "bg-fail/[0.08]" : "bg-black/30"}`}
              >
                <span className={r.flag?.tone === "fail" ? "text-fail-ink" : "text-sky-soft"}>{r.k}:</span>
                <span className="flex min-w-0 flex-wrap items-center gap-2 break-all text-ink">
                  {["From", "Reply-To", "Subject"].includes(r.k) ? <Typewriter text={r.v} cps={50} /> : r.v}
                  {r.flag && <Badge tone={r.flag.tone}>{r.flag.text}</Badge>}
                </span>
              </div>
            ))}
            {!!p.attachments?.length && (
              <div className="grid gap-1 rounded-lg bg-black/30 px-4 py-3 font-mono text-[13px] sm:grid-cols-[180px_1fr] sm:gap-4">
                <span className="text-sky-soft">Attachments:</span>
                <span className="flex min-w-0 flex-col gap-1 text-ink">
                  {p.attachments.map((a) => (
                    <span key={a.filename} className="break-all">
                      {a.filename} <span className="text-ink-dim">· {a.content_type} · {(a.size / 1024).toFixed(1)} KB</span>
                    </span>
                  ))}
                </span>
              </div>
            )}
            {p.received.length > 0 && (
              <div className="grid gap-1 rounded-lg bg-black/30 px-4 py-3 font-mono text-[13px] sm:grid-cols-[180px_1fr] sm:gap-4">
                <span className="text-sky-soft">Received ({p.received.length} {p.received.length === 1 ? "hop" : "hops"}):</span>
                <ol className="flex min-w-0 flex-col gap-2 text-ink-muted">
                  {p.received.map((h, i) => (
                    <li key={i} className="break-all">
                      <span className="mr-2 text-ink-dim">{i + 1}.</span>
                      {h.split(/(\[[0-9a-f.:]+\])/i).map((part, j) => (/^\[[0-9a-f.:]+\]$/i.test(part) ? <span key={j} className="text-pink-soft">{part}</span> : part))}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </Card>
      </Reveal>

      {/* Next steps */}
      <Reveal className="mt-6">
        <Card className="grid items-center gap-5 p-6 md:grid-cols-[1fr_auto]">
          <div>
            <h2 className="flex items-center gap-2 font-display text-[17px] font-semibold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-soft" /> Next steps
            </h2>
            <p className="mt-1.5 text-[13.5px] text-ink-muted">Check whether the sender's domain is set up to stop spoofing, or save this verdict for your records.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {scanTarget && (
              <Link to={`/results/${scanTarget}`} {...magnetic} className="btn btn-primary btn-magnetic h-10 px-4 text-[13px]">
                <Globe className="h-4 w-4" /> Scan {scanTarget}
              </Link>
            )}
            <button className="btn btn-secondary h-10 px-4 text-[13px]" onClick={() => (downloadFile("mailguard-verdict.json", JSON.stringify(v, null, 2)), flashSaved())}>
              <DoneIcon done={saved}>
                <Braces className="h-4 w-4" />
              </DoneIcon>{" "}
              Download JSON
            </button>
          </div>
        </Card>
      </Reveal>
    </div>
  );
}
