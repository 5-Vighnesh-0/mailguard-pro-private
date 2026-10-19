import { AlertTriangle, CheckCircle2, FileUp, Loader2, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import heroPhoto from "../assets/pages/reports.webp";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import { Badge, Card, CopyButton, ErrorPanel, Reveal, Skeleton } from "../components/ui";
import { api, ApiError } from "../lib/api";
import type { Tone } from "../lib/format";
import type { InboxSource, ReportInbox as Inbox } from "../lib/types";
import { usePageTitle } from "../lib/usePageTitle";

// Passed / failed: a colour-blind-safe pair (blue, orange), validated on the dark surface; a legend names them
const PASS = "#3987e5";
const FAIL = "#d95926";

const STEP: Record<Inbox["verdict"]["step"], { label: string; tone: Tone }> = {
  wait: { label: "Collecting", tone: "neutral" },
  fix: { label: "Fix senders first", tone: "warn" },
  quarantine: { label: "Ready for p=quarantine", tone: "pass" },
  reject: { label: "Ready for p=reject", tone: "pass" },
  done: { label: "Fully enforced", tone: "pass" },
};

const fmt = (n: number) => n.toLocaleString("en-US");
const day = (unix: number) => new Date(unix * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Every day from the first to the last report, with days that have no report as empty gaps (an honest time axis) */
function everyDay(points: Inbox["verdict"]["timeline"]) {
  const known = new Map(points.map((p) => [p.date, p]));
  const out: Inbox["verdict"]["timeline"] = [];
  for (let t = Date.parse(points[0].date); t <= Date.parse(points[points.length - 1].date); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    out.push(known.get(date) ?? { date, passed: 0, failed: 0 });
  }
  return out;
}

function Timeline({ data: points }: { data: Inbox["verdict"]["timeline"] }) {
  const [tip, setTip] = useState<string | null>(null);
  const data = everyDay(points);
  const max = Math.max(1, ...data.map((d) => d.passed + d.failed));
  return (
    <div>
      <ul className="mb-4 flex gap-5 text-[13px] text-ink-muted" aria-label="Legend">
        <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: PASS }} />Passed DMARC</li>
        <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: FAIL }} />Failed</li>
      </ul>
      <div className="flex h-40 items-end gap-[3px]">
        {data.map((d) => {
          const text = `${d.date}: ${fmt(d.passed)} passed, ${fmt(d.failed)} failed`;
          return (
            <div
              key={d.date}
              tabIndex={0}
              aria-label={text}
              onMouseEnter={() => setTip(text)}
              onMouseLeave={() => setTip(null)}
              onFocus={() => setTip(text)}
              onBlur={() => setTip(null)}
              className="flex h-full min-w-0 max-w-[36px] flex-1 flex-col justify-end gap-[2px] outline-offset-2 hover:brightness-125 focus-visible:brightness-125"
            >
              {d.failed > 0 && <div className="rounded-t-[4px]" style={{ height: `${(d.failed / max) * 100}%`, background: FAIL }} />}
              <div className={d.failed ? "" : "rounded-t-[4px]"} style={{ height: `${(d.passed / max) * 100}%`, background: PASS }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[11px] text-ink-dim" style={{ maxWidth: data.length * 39 }}>
        <span>{data[0]?.date}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
      <p aria-hidden className={`mt-2 min-h-[1.25rem] font-mono text-[12px] text-ink-muted ${tip ? "" : "opacity-0"}`}>{tip ?? " "}</p>
    </div>
  );
}

function Sources({ title, icon, rows, note, empty }: { title: string; icon: React.ReactNode; rows: InboxSource[]; note: string; empty: string }) {
  return (
    <Card className="p-5 sm:p-6">
      <h3 className="flex items-center gap-2 text-[16px] font-semibold text-white">{icon}{title} <span className="font-mono text-[13px] text-ink-dim">{rows.length}</span></h3>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">{note}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-[13px] text-ink-dim">{empty}</p>
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-white/[0.06]">
          {rows.map((s) => (
            <li key={s.source_ip} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-white">{s.sender.name ?? s.sender.host ?? "Unknown sender"}</p>
                <p className="break-all font-mono text-[12px] text-ink-dim">
                  {s.source_ip}
                  {s.sender.how && <> · named by {s.sender.how}</>} · seen by {s.receivers.join(", ")}
                </p>
                {s.fix && <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">{s.fix}</p>}
              </div>
              <p className="shrink-0 font-mono text-[13px] tabular-nums text-ink-muted sm:text-right">
                {fmt(s.count)} msgs{s.fail > 0 && <> · <span className="text-white">{fmt(s.fail)} failed</span></>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function ReportInbox() {
  const { token = "" } = useParams();
  const [data, setData] = useState<Inbox | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  usePageTitle(data ? `DMARC reports · ${data.domain}` : "DMARC report inbox");

  const load = useCallback(
    () => api.reportInbox(token).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load the report inbox.")),
    [token],
  );
  useEffect(() => {
    load();
  }, [load]);

  const upload = async (files: FileList) => {
    setBusy(true);
    setNotice(null);
    let stored = 0, dupes = 0;
    const problems: string[] = [];
    for (const f of Array.from(files)) {
      try {
        const r = await api.reportInboxUpload(token, f);
        if (r.stored) stored++;
        else dupes++;
      } catch (e) {
        problems.push(`${f.name}: ${e instanceof ApiError ? e.message : "upload failed"}`);
      }
    }
    setNotice([stored && `${stored} report${stored > 1 ? "s" : ""} added`, dupes && `${dupes} already here`, ...problems].filter(Boolean).join(" · "));
    await load();
    setBusy(false);
  };

  const remove = async () => {
    if (!window.confirm(`Delete the report inbox for ${data?.domain} and every report in it? This can't be undone.`)) return;
    try {
      await api.reportInboxDelete(token);
      setGone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't delete the inbox.");
    }
  };

  const back = <Link to="/reports" className="btn btn-secondary h-10 px-4 text-[13px]">Back to DMARC reports</Link>;
  if (gone) return <div className="px-4 py-20"><ErrorPanel title="Inbox deleted" message="The inbox and all its reports are gone. Remove its address from your DMARC record's rua= too." action={back} /></div>;
  if (error && !data) return <div className="px-4 py-20"><ErrorPanel title="Link not valid" message={error} action={back} /></div>;

  const v = data?.verdict;
  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      <PageHero photo={heroPhoto} position="80% 50%" eyebrow="Private link · Hosted DMARC reports">
        <h1 className={HERO_TITLE}>{data ? data.domain : "Report inbox"}</h1>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-muted">
          Every DMARC report sent here, combined: who sends mail as your domain, what passes, and when it's safe to tighten your policy.
        </p>
      </PageHero>

      {!data || !v ? (
        <div className="mt-8 flex flex-col gap-4"><Skeleton className="h-40 rounded-3xl" /><Skeleton className="h-64 rounded-3xl" /></div>
      ) : (
        <div className="mt-8 flex flex-col gap-6">
          <Reveal>
            <Card className="p-5 sm:p-7">
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={STEP[v.step].tone} dot>{STEP[v.step].label}</Badge>
                {v.policy && <Badge tone="neutral" keepCase>p={v.policy}</Badge>}
              </div>
              <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-white">{v.message}</p>
              <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  ["Reports", fmt(v.reports)],
                  ["Days covered", fmt(v.covered_days)],
                  ["Messages", fmt(v.total)],
                  ["Your mail passing", v.legit_pass_rate === null ? "–" : `${v.legit_pass_rate}%`],
                ].map(([k, val]) => (
                  <div key={k}><dt className="text-[12px] text-ink-dim">{k}</dt><dd className="font-mono text-[20px] font-semibold tabular-nums text-white">{val}</dd></div>
                ))}
              </dl>
              {v.reports > 0 && (
                <p className="mt-4 text-[12.5px] text-ink-dim">
                  Last {v.window_days} days up to {day(v.as_of)}, from {v.receivers.join(", ")}.
                </p>
              )}
            </Card>
          </Reveal>

          <Reveal>
            <Card className="p-5 sm:p-7">
              <h2 className="flex items-center gap-2 text-[18px] font-semibold text-white">
                {data.receiving ? <CheckCircle2 className="h-5 w-5 text-pass" /> : <AlertTriangle className="h-5 w-5 text-warn" />}
                {data.receiving ? "Your DMARC record sends reports here" : "Point your DMARC reports here"}
              </h2>
              <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-ink-muted">
                Your private reporting address is <code className="font-mono text-violet-soft">{data.address}</code>. Publish this as the TXT record at{" "}
                <code className="font-mono text-violet-soft">_dmarc.{data.domain}</code>
                {data.dmarc_record ? " (it keeps your current policy and adds the address):" : ":"}
              </p>
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/[0.08] bg-black/30 p-3">
                <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-white">{data.suggested_record}</code>
                <CopyButton text={data.suggested_record} toast="DMARC record copied" />
              </div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-ink-dim">
                Reports sent to this address arrive here by themselves, usually once a day from each mail provider. You can also upload older reports below; they count the same.
              </p>
            </Card>
          </Reveal>

          {v.timeline.length > 0 && (
            <Reveal>
              <Card className="p-5 sm:p-7">
                <h2 className="text-[18px] font-semibold text-white">Messages per day</h2>
                <p className="mb-5 mt-1 text-[13px] text-ink-muted">Every message receivers saw from your domain, by the day their report covers.</p>
                <Timeline data={v.timeline} />
              </Card>
            </Reveal>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Sources title="Yours, failing" icon={<ShieldAlert className="h-5 w-5 text-warn" />} rows={v.yours_failing}
              note="Services that look like yours but don't pass DMARC. Fix these before tightening, or their mail goes to spam."
              empty="None. Every sender you use passes." />
            <Sources title="Probably fake" icon={<ShieldAlert className="h-5 w-5 text-fail-ink" />} rows={v.spoofing}
              note="Unknown servers failing every check. Enforcement (quarantine, then reject) is what stops these."
              empty="None seen in this window." />
          </div>
          <Sources title="Passing" icon={<ShieldCheck className="h-5 w-5 text-pass" />} rows={v.passing}
            note="Sending as your domain and passing DMARC (or failing only a trickle)." empty="Nothing yet." />

          <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-[16px] font-semibold text-white">Add reports</h2>
              <p className="mt-1 text-[13px] text-ink-muted">Upload .xml, .xml.gz or .zip reports. Reports already here are skipped.</p>
              {notice && <p role="status" className="mt-2 text-[13px] text-white">{notice}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary h-10 px-4 text-[13px]" disabled={busy} onClick={() => fileRef.current?.click()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Upload reports
              </button>
              <button className="btn btn-ghost h-10 px-4 text-[13px]" onClick={remove}><Trash2 className="h-4 w-4" /> Delete inbox</button>
            </div>
            <input ref={fileRef} type="file" accept=".xml,.gz,.zip" multiple className="hidden" onChange={(e) => {
              if (e.target.files?.length) upload(e.target.files);
              e.target.value = "";
            }} />
          </Card>
        </div>
      )}
    </div>
  );
}
