import { motion } from "motion/react";
import { FileCode2, Sparkles } from "lucide-react";
import { useState } from "react";
import type { GeneratedRecord } from "../../lib/types";
import { Badge, Card, CopyButton, Reveal, SplitReveal } from "../ui";

/** How the record looks in a BIND zone file (long TXT split into quoted strings). */
function zoneLine(r: GeneratedRecord, domain: string) {
  const host = r.host === "@" ? `${domain}.` : `${r.host}.`;
  return `${host} 3600 IN TXT ${r.strings.map((s) => `"${s.replace(/"/g, '\\"')}"`).join(" ")}`;
}

export default function SuggestedRecords({ records, domain }: { records: GeneratedRecord[]; domain: string }) {
  const [format, setFormat] = useState<"value" | "zone">("value");
  if (!records.length) return null;

  return (
    <section className="mt-14">
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 font-display text-[28px] font-semibold tracking-tight text-white">
              <Sparkles className="h-6 w-6 text-pink-soft" />
              <SplitReveal text="Suggested records" />
            </h2>
            <p className="mt-1 max-w-2xl text-[14px] text-ink-muted">
              Built from what {domain} publishes today. Review before publishing: nothing is changed automatically, and DKIM keys must be created by your mail provider.
            </p>
          </div>
          <div className="flex rounded-xl border border-white/[0.06] bg-black/30 p-1">
            {(
              [
                ["value", "DNS panel value"],
                ["zone", "Zone file"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} onClick={() => setFormat(k)} className={`relative rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${format === k ? "text-white" : "text-ink-muted hover:text-white"}`}>
                {format === k && <motion.span layoutId="rec-format" className="absolute inset-0 rounded-lg bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </Reveal>

      <div className="grid gap-4 lg:grid-cols-2">
        {records.map((r, i) => {
          const text = r.type === "FILE" || format === "value" ? r.value : zoneLine(r, domain);
          return (
            <Reveal key={r.id} delay={Math.min(i, 3) * 0.05} from="scale">
              <Card hover className="flex h-full flex-col rounded-2xl p-5 print:break-inside-avoid">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-[16px] font-semibold text-white">
                    {r.type === "FILE" && <FileCode2 className="h-4 w-4 text-sky-soft" />}
                    {r.title}
                  </h3>
                  <div className="flex gap-1.5">
                    {typeof r.lookups === "number" && <Badge tone={r.lookups <= 8 ? "pass" : "warn"}>{r.lookups}/10 lookups</Badge>}
                    <Badge tone={r.status === "new" ? "violet" : r.status === "manual" ? "warn" : "info"}>{r.status === "new" ? "add" : r.status}</Badge>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 text-[12px]">
                  <span className="label-tech text-ink-dim">{r.type === "FILE" ? "URL" : `${r.type} host`}</span>
                  <code className="min-w-0 break-all font-mono text-sky-soft">{r.host}</code>
                </div>
                <div className="relative mt-3">
                  <pre className="code-shell scrollbar-thin max-h-56 overflow-auto whitespace-pre-wrap break-all p-3 pr-10 font-mono text-[12px] leading-5 text-pass" data-lenis-prevent>
                    {text}
                  </pre>
                  <CopyButton text={text} label="" toast={`${r.title} copied`} className="absolute right-1.5 top-1.5 !px-1.5" />
                </div>
                {r.current && r.type !== "FILE" && (
                  <p className="mt-2 break-all font-mono text-[11px] text-ink-dim">
                    <span className="text-ink-dim/80">Current: </span>
                    {r.current.length > 160 ? `${r.current.slice(0, 160)}…` : r.current}
                  </p>
                )}
                <ul className="mt-3 flex flex-1 flex-col gap-1.5">
                  {r.notes.map((n) => (
                    <li key={n} className="flex gap-2 text-[12.5px] leading-relaxed text-ink-muted">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-violet-soft" />
                      {n}
                    </li>
                  ))}
                </ul>
              </Card>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}
