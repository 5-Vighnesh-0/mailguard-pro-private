import { motion } from "motion/react";
import { AlertTriangle, ArrowRight, BellOff, BellRing, CheckCircle2, CircleDot, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import PageHero from "../components/PageHero";
import { Badge, Card, ErrorPanel, Reveal } from "../components/ui";
import heroPhoto from "../assets/pages/monitor.webp";
import { api, ApiError } from "../lib/api";
import { gradeTone, severityTone, timeAgo, toneText } from "../lib/format";
import type { MonitorStatus } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";

function fmt(v: unknown): string {
  if (Array.isArray(v)) return v.length ? v.join(", ") : "none";
  if (v === null || v === undefined || v === "") return "none";
  return String(v);
}

export default function Monitor() {
  usePageTitle("Monitoring");
  const { token = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<MonitorStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in dev
    started.current = true;
    const confirming = params.get("confirm") === "1";
    const call = confirming ? api.monitorConfirm(token) : api.monitorStatus(token);
    call
      .then((d) => {
        setData(d);
        // Drop ?confirm=1 so a refresh doesn't re-confirm
        if (confirming) setParams({}, { replace: true });
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load monitoring."));
  }, [token, params, setParams]);

  if (removed)
    return (
      <div className="px-4 py-20">
        <ErrorPanel title="Monitoring stopped" message="We deleted this watch and its history. You won't get any more emails about it." action={<Link to="/" className="btn btn-secondary h-10 px-4 text-[13px]">Back to scanner</Link>} />
      </div>
    );
  if (error) return <div className="px-4 py-20"><ErrorPanel title="Link not valid" message={error} action={<Link to="/" className="btn btn-secondary h-10 px-4 text-[13px]">Back to scanner</Link>} /></div>;
  if (!data)
    return (
      <div className="grid min-h-[50vh] place-items-center">
        <Loader2 className="h-8 w-8 animate-spin text-violet-soft" />
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6">
      <PageHero photo={heroPhoto} position="80% 50%" eyebrow="Watching public DNS · alerts by email">
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        <Card className="bg-void/70 p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 label-tech text-violet-soft">
                <BellRing className="h-3.5 w-3.5" /> Monitoring
              </p>
              <h1 className="mt-2 font-mono text-2xl font-semibold tracking-tight text-white sm:text-[38px]">{data.domain}</h1>
              <p className="mt-2 text-[13.5px] text-ink-muted">
                Alerts go to {data.email} · checked every {data.interval_hours} h
              </p>
            </div>
            {data.last_grade && (
              <div className="text-right">
                <span className={`display-wide font-display text-6xl font-extrabold tracking-[-0.04em] ${toneText[gradeTone(data.last_grade)]}`}>{data.last_score}</span>
                <span className="ml-1 font-mono text-sm text-ink-dim">/100 · {data.last_grade}</span>
              </div>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Badge tone={data.confirmed ? "pass" : "warn"} dot>
              {data.confirmed ? "Active" : "Awaiting confirmation"}
            </Badge>
            <Badge tone="neutral">{data.last_checked ? `Last checked ${timeAgo(data.last_checked)}` : "Not checked yet"}</Badge>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to={`/results/${data.domain}`} className="btn btn-primary h-10 px-4 text-[13px]">
              Open full report <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Stop monitoring ${data.domain} and delete its history?`)) return;
                setBusy(true);
                try {
                  await api.monitorDelete(token);
                  setRemoved(true);
                } catch (e) {
                  setError(e instanceof ApiError ? e.message : "Couldn't stop monitoring.");
                }
              }}
              className="btn btn-danger h-10 px-4 text-[13px]"
            >
              <BellOff className="h-4 w-4" /> Stop monitoring
            </button>
          </div>
        </Card>
      </motion.div>
      </PageHero>

      <Reveal>
      <h2 className="font-display text-[28px] font-extrabold tracking-[-0.025em] text-white">History</h2>
      <ol className="relative mt-4 border-l border-white/[0.08] pl-6">
        {data.events.length === 0 && <li className="text-[13.5px] text-ink-muted">No checks yet. The first scan runs on the next schedule.</li>}
        {data.events.map((ev, i) => (
          <motion.li key={`${ev.at}-${i}`} className="mb-6" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 8) * 0.05 }}>
            <span className="absolute -left-[7px] mt-1.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-void">
              {ev.kind === "change" ? <AlertTriangle className="h-3.5 w-3.5 text-warn" /> : ev.kind === "error" ? <CircleDot className="h-3.5 w-3.5 text-fail-ink" /> : <CheckCircle2 className="h-3.5 w-3.5 text-pass" />}
            </span>
            <p className="font-mono text-[11px] text-ink-dim">{new Date(ev.at * 1000).toLocaleString()}</p>
            <p className="mt-1 text-[14px] text-white">{ev.summary}</p>
            {ev.changes.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1.5">
                {ev.changes.map((c) => (
                  <li key={c.field} className="rounded-lg border border-white/[0.05] bg-black/25 px-3 py-2 text-[12.5px]">
                    <span className="flex items-center gap-2">
                      <Badge tone={severityTone[c.severity]}>{c.severity}</Badge>
                      <span className="text-white">{c.label}</span>
                    </span>
                    <span className="mt-1 block break-all font-mono text-[11.5px] text-ink-muted">
                      <span className="text-fail-ink/90">{fmt(c.before)}</span> → <span className="text-pass">{fmt(c.after)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </motion.li>
        ))}
      </ol>
      </Reveal>
    </div>
  );
}
