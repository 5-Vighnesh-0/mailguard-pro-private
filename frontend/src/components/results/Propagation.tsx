import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Globe2, RefreshCw, ServerCog, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "../../lib/api";
import type { PropagationResult, ResolverAnswer } from "../../lib/types";
import { Badge, Card, Reveal, SplitReveal } from "../ui";

const RECORDS = [
  { key: "spf", label: "SPF" },
  { key: "dmarc", label: "DMARC" },
  { key: "mx", label: "MX" },
  { key: "mtasts", label: "MTA-STS" },
  { key: "tlsrpt", label: "TLS-RPT" },
  { key: "dkim", label: "DKIM" },
  { key: "ns", label: "NS" },
] as const;

const STATUS_LABEL: Record<ResolverAnswer["status"], string> = {
  ok: "Answered",
  no_answer: "No record",
  nxdomain: "NXDOMAIN",
  timeout: "Timed out",
  error: "Error",
};

/** Icon that bounces in just after its row; print shows it at rest. */
function Pop({ i, className, children }: { i: number; className?: string; children: ReactNode }) {
  return (
    <motion.span className={`${className ?? "inline-flex"} print:!transform-none`} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 14, delay: i * 0.06 + 0.15 }}>
      {children}
    </motion.span>
  );
}

function AnswerCell({ a }: { a: ResolverAnswer }) {
  if (a.status !== "ok") return <span className="text-ink-dim">{STATUS_LABEL[a.status]}</span>;
  return (
    <span className="flex flex-col gap-0.5">
      {a.answers.slice(0, 3).map((x) => (
        <span key={x} className="break-all">
          {x.length > 110 ? `${x.slice(0, 110)}…` : x}
        </span>
      ))}
      {a.answers.length > 3 && <span className="text-ink-dim">+{a.answers.length - 3} more</span>}
    </span>
  );
}

/** One record's answers: authoritative server first, then each public resolver. */
function ResultTable({ data }: { data: PropagationResult }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <code className="font-mono text-[12.5px] text-sky-soft">
          {data.type} {data.name}
        </code>
        {data.consistent ? (
          <Badge tone="pass" dot>
            All resolvers agree
          </Badge>
        ) : data.stale.length ? (
          <Badge tone="warn" dot>
            {data.stale.length} still showing an old answer
          </Badge>
        ) : (
          <Badge tone="neutral">Authoritative server didn't answer</Badge>
        )}
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[720px] text-left print:min-w-0">
          <thead className="bg-white/[0.03]">
            <tr className="label-tech text-ink-dim">
              <th className="px-5 py-3 font-medium">Resolver</th>
              <th className="px-4 py-3 font-medium">Answer</th>
              <th className="px-4 py-3 font-medium">TTL</th>
              <th className="px-4 py-3 font-medium">Time</th>
              <th className="px-5 py-3 text-right font-medium">Matches source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04] font-mono text-[12px]">
            {data.authoritative && (
              <tr className="bg-violet/[0.06]">
                <td className="px-5 py-3">
                  <span className="flex items-center gap-2 text-white">
                    <ServerCog className="h-4 w-4 text-violet-soft" /> Authoritative
                  </span>
                  <span className="text-[11px] text-ink-dim">{data.authoritative.server ?? "—"}</span>
                </td>
                <td className="px-4 py-3 text-ink">
                  <AnswerCell a={data.authoritative} />
                </td>
                <td className="px-4 py-3 text-ink-muted">{data.authoritative.ttl ?? "—"}</td>
                <td className="px-4 py-3 text-ink-muted">{data.authoritative.ms} ms</td>
                <td className="px-5 py-3 text-right text-violet-soft">source of truth</td>
              </tr>
            )}
            {data.resolvers.map((r, i) => (
              <motion.tr key={r.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }}>
                <td className="px-5 py-3">
                  <span className="text-white">{r.provider}</span>
                  <span className="block text-[11px] text-ink-dim">{r.server}</span>
                </td>
                <td className="px-4 py-3 text-ink-muted">
                  <AnswerCell a={r} />
                </td>
                <td className="px-4 py-3 text-ink-muted">{r.ttl ?? "—"}</td>
                <td className="px-4 py-3 text-ink-muted">{r.ms} ms</td>
                <td className="px-5 py-3 text-right">
                  {r.matches === true ? (
                    <Pop i={i} className="ml-auto flex w-4">
                      <CheckCircle2 className="h-4 w-4 text-pass" />
                    </Pop>
                  ) : r.matches === false ? (
                    <span className="inline-flex items-center gap-1 text-warn">
                      <Pop i={i}>
                        <XCircle className="h-4 w-4" />
                      </Pop>{" "}
                      cached old value
                    </span>
                  ) : (
                    <span className="text-ink-dim">—</span>
                  )}
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-white/[0.05] px-5 py-3 text-[11.5px] text-ink-dim">
        A resolver keeps an old answer until its TTL runs out. "Cached old value" rows fix themselves within that many seconds.
      </p>
    </>
  );
}

export default function Propagation({ domain, selector }: { domain: string; selector?: string }) {
  const [record, setRecord] = useState<string>("spf");
  const [data, setData] = useState<PropagationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const seq = useRef(0);
  // Filled when the PDF report is requested, so the printout has every record, not just this tab
  const [all, setAll] = useState<PropagationResult[]>([]);

  useEffect(() => {
    const onPrint = (e: Event) => {
      const keys = RECORDS.map((r) => r.key).filter((k) => k !== "dkim" || selector);
      const job = Promise.allSettled(keys.map((k) => api.propagation(domain, k, k === "dkim" ? selector ?? "" : ""))).then((rs) =>
        setAll(rs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))),
      );
      (e as CustomEvent<{ waitFor: Promise<unknown>[] }>).detail.waitFor.push(job);
    };
    window.addEventListener("mg:print-request", onPrint);
    return () => window.removeEventListener("mg:print-request", onPrint);
  }, [domain, selector]);

  const run = useCallback(() => {
    const id = ++seq.current; // a slower answer for a previous tab must not land
    setLoading(true);
    setError(null);
    api
      .propagation(domain, record, record === "dkim" ? selector ?? "" : "")
      .then((d) => id === seq.current && setData(d))
      .catch((e) => id === seq.current && setError(e instanceof ApiError ? e.message : "Check failed"))
      .finally(() => id === seq.current && setLoading(false));
  }, [domain, record, selector]);

  useEffect(() => {
    if (record === "dkim" && !selector) {
      setData(null);
      setError("Run the scan with a DKIM selector first (or one must be discovered) to check DKIM here.");
      return;
    }
    run();
  }, [run, record, selector]);

  return (
    <section className="mt-14">
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 font-display text-[28px] font-semibold tracking-tight text-white">
              <Globe2 className="h-6 w-6 text-sky-soft" />
              <SplitReveal text="Live DNS check" />
            </h2>
            <p className="mt-1 max-w-2xl text-[14px] text-ink-muted">
              The same record asked of Google, Cloudflare, Quad9 and OpenDNS right now, compared with your authoritative nameserver. After a DNS change, rows turn green as each cache refreshes.
            </p>
          </div>
          <button onClick={run} disabled={loading} className="btn btn-glass h-10 px-4 text-[13px]">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Check again
          </button>
        </div>
      </Reveal>

      <Reveal className={all.length ? "print:hidden" : undefined}>
        <Card className="overflow-hidden rounded-2xl">
          <div className="scrollbar-thin flex gap-1 overflow-x-auto border-b border-white/[0.05] p-2">
            {RECORDS.map((r) => (
              <button
                key={r.key}
                onClick={() => setRecord(r.key)}
                className={`relative shrink-0 rounded-lg px-3 py-1.5 font-mono text-[12px] ${record === r.key ? "text-white" : "text-ink-muted hover:text-white"}`}
              >
                {record === r.key && <motion.span layoutId="prop-tab" className="absolute inset-0 rounded-lg bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
                <span className="relative">{r.label}</span>
              </button>
            ))}
          </div>

          {error && <p className="px-5 py-6 text-[13px] text-ink-muted">{error}</p>}

          {!error && (
            <AnimatePresence mode="wait">
              <motion.div key={`${record}-${data?.checked_at ?? "loading"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                {data && data.record === record ? (
                  <ResultTable data={data} />
                ) : (
                  <div className="flex flex-col gap-2 p-5">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <div key={i} className="skeleton h-10" />
                    ))}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </Card>
      </Reveal>
      {all.length > 0 && (
        <div className="hidden flex-col gap-4 print:flex">
          {all.map((d) => (
            <Card key={d.record} className="overflow-hidden rounded-2xl">
              <p className="label-tech px-5 pt-4">{RECORDS.find((r) => r.key === d.record)?.label ?? d.record}</p>
              <ResultTable data={d} />
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
