import { ArrowRight, FileText } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import heroPhoto from "../assets/pages/reports.webp";
import DomainSearch from "../components/DomainSearch";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import { Card, CountUp, Reveal, RiseText } from "../components/ui";
import { BY_RANK, DMARC_MIX, EXTRAS, MISTAKES, REPORT } from "../data/stateOfEmail";
import { usePageTitle } from "../lib/usePageTitle";

// Chart colours, validated for the dark surface (#100e1a) with the dataviz palette checker:
// lightness band, chroma, colour-blind and normal-vision separation, 3:1 contrast. Text never uses them.
const SINGLE = "#8781ff";
const DMARC_COLORS: Record<string, string> = { "none-record": "#d55181", "p-none": "#c98500", quarantine: "#199e70", reject: "#3987e5" };
const ALL_COLOR = "#3987e5";
const TOP_COLOR = "#d95926";

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (v: number) => `${v.toFixed(1)}%`;

/** One tooltip per chart: the hovered or focused mark's text, shown under the chart */
function useTip() {
  const [tip, setTip] = useState<string | null>(null);
  const bind = (text: string) => ({
    tabIndex: 0,
    "aria-label": text,
    onMouseEnter: () => setTip(text),
    onMouseLeave: () => setTip(null),
    onFocus: () => setTip(text),
    onBlur: () => setTip(null),
  });
  return { tip, bind };
}

function Tip({ text }: { text: string | null }) {
  return (
    <p aria-hidden className={`mt-4 min-h-[1.5rem] font-mono text-[12px] text-ink-muted transition-opacity ${text ? "opacity-100" : "opacity-0"}`}>
      {text ?? " "}
    </p>
  );
}

function ChartCard({ title, sub, children, table }: { title: string; sub: string; children: ReactNode; table: ReactNode }) {
  return (
    <Reveal>
      <Card className="p-5 sm:p-7">
        <h2 className="font-display text-[clamp(1.25rem,1rem+0.8vw,1.6rem)] font-bold tracking-[-0.02em] text-white">{title}</h2>
        <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-muted">{sub}</p>
        <div className="mt-6">{children}</div>
        <details className="mt-4 text-[13px] text-ink-muted">
          <summary className="cursor-pointer text-ink-dim hover:text-white">Show as table</summary>
          <div className="mt-3 overflow-x-auto">{table}</div>
        </details>
      </Card>
    </Reveal>
  );
}

const TH = "py-1.5 pr-6 text-left font-medium text-ink-dim";
const TD = "py-1.5 pr-6 tabular-nums";

function PopularityChart() {
  const { tip, bind } = useTip();
  return (
    <ChartCard
      title="Protection falls with popularity"
      sub="Share of mail domains that can be impersonated (no DMARC policy that blocks fakes), by Tranco rank."
      table={
        <table>
          <thead><tr><th className={TH}>Rank</th><th className={TH}>Mail domains</th><th className={TH}>Can be impersonated</th><th className={TH}>Fully protected</th><th className={TH}>DMARC p=reject</th></tr></thead>
          <tbody>{BY_RANK.map((r) => <tr key={r.band}><td className={TD}>{r.band}</td><td className={TD}>{fmt(r.n)}</td><td className={TD}>{r.impersonable}%</td><td className={TD}>{r.protected}%</td><td className={TD}>{r.reject}%</td></tr>)}</tbody>
        </table>
      }
    >
      <ul className="flex flex-col gap-3">
        {BY_RANK.map((r) => (
          <li key={r.band} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 sm:grid-cols-[9rem_1fr]">
            <span className="text-[13px] text-ink-muted">{r.band}</span>
            <div className="flex items-center gap-3">
              <div
                {...bind(`${r.band}: ${r.impersonable}% can be impersonated · ${r.protected}% fully protected · ${fmt(r.n)} mail domains`)}
                className="h-7 rounded-r-[4px] outline-offset-2 transition-[filter] hover:brightness-125 focus-visible:brightness-125"
                style={{ width: `${r.impersonable}%`, background: SINGLE }}
              />
              <span className="font-mono text-[13px] tabular-nums text-white">{r.impersonable}%</span>
            </div>
          </li>
        ))}
      </ul>
      <Tip text={tip} />
    </ChartCard>
  );
}

function DmarcChart() {
  const { tip, bind } = useTip();
  return (
    <ChartCard
      title="Most domains don't block fake mail"
      sub={`What the DMARC record of each of the ${fmt(REPORT.mailDomains)} mail domains tells inboxes to do with mail that fails the checks.`}
      table={
        <table>
          <thead><tr><th className={TH}>DMARC</th><th className={TH}>Mail domains</th></tr></thead>
          <tbody>{DMARC_MIX.map((d) => <tr key={d.key}><td className={TD}>{d.label}</td><td className={TD}>{d.pct}%</td></tr>)}</tbody>
        </table>
      }
    >
      {/* 2px gaps between segments; the first and last ends are rounded */}
      <div className="flex h-10 gap-[2px] overflow-hidden rounded-[4px]">
        {DMARC_MIX.map((d) => (
          <div
            key={d.key}
            {...bind(`${d.label}: ${d.pct}% of mail domains`)}
            className="h-full outline-offset-[-2px] transition-[filter] hover:brightness-125 focus-visible:brightness-125"
            style={{ width: `${d.pct}%`, background: DMARC_COLORS[d.key] }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[11px] text-ink-dim">
        <span>← fakes delivered</span>
        <span>fakes blocked →</span>
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {DMARC_MIX.map((d) => (
          <li key={d.key} className="flex items-start gap-2">
            <span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-[3px]" style={{ background: DMARC_COLORS[d.key] }} />
            <span>
              <span className="block font-mono text-[18px] font-semibold tabular-nums text-white">{d.pct}%</span>
              <span className="text-[12.5px] text-ink-muted">{d.label}</span>
            </span>
          </li>
        ))}
      </ul>
      <Tip text={tip} />
    </ChartCard>
  );
}

function ExtrasChart() {
  const { tip, bind } = useTip();
  const max = 30; // a shared scale for both series, a little past the largest value
  return (
    <ChartCard
      title="Beyond the basics: encryption and branding"
      sub="MailGuard doesn't score these, but they show who went further. The top 100 lead on everything except DNSSEC."
      table={
        <table>
          <thead><tr><th className={TH}>Feature</th><th className={TH}>All mail domains</th><th className={TH}>Top 100</th></tr></thead>
          <tbody>{EXTRAS.map((e) => <tr key={e.label}><td className={TD}>{e.label}</td><td className={TD}>{pct(e.all)}</td><td className={TD}>{pct(e.top)}</td></tr>)}</tbody>
        </table>
      }
    >
      <ul className="mb-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink-muted" aria-label="Legend">
        <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: ALL_COLOR }} />All mail domains</li>
        <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: TOP_COLOR }} />Top 100</li>
      </ul>
      <ul className="flex flex-col gap-4">
        {EXTRAS.map((e) => (
          <li key={e.label} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 sm:grid-cols-[9rem_1fr]">
            <span className="text-[13px] text-ink-muted">{e.label}</span>
            <div className="flex flex-col gap-[2px]">
              {([["All mail domains", e.all, ALL_COLOR], ["Top 100", e.top, TOP_COLOR]] as const).map(([who, v, color]) => (
                <div key={who} className="flex items-center gap-2">
                  <div
                    {...bind(`${e.label}: ${pct(v)} of ${who.toLowerCase()}`)}
                    className="h-3.5 rounded-r-[4px] outline-offset-2 transition-[filter] hover:brightness-125 focus-visible:brightness-125"
                    style={{ width: `${(v / max) * 100}%`, minWidth: 3, background: color }}
                  />
                  <span className="font-mono text-[11.5px] tabular-nums text-ink-muted">{pct(v)}</span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <Tip text={tip} />
    </ChartCard>
  );
}

const HEADLINES = [
  { value: REPORT.impersonable, label: "of mail domains can be impersonated", note: "No DMARC policy tells inboxes to block fake mail in their name." },
  { value: REPORT.fullyProtected, label: "are fully protected", note: "Valid SPF, a verified DKIM key, and DMARC enforced on all mail." },
  { value: REPORT.spfBroken, label: "have a broken SPF record", note: "It fails under RFC 7208, so it counts for nothing. Most owners don't know." },
];

export default function StateOfEmail() {
  usePageTitle("State of email security 2026");
  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 sm:px-6 lg:px-12">
      <PageHero photo={heroPhoto} position="60% 50%" eyebrow={<>Research · October 2026 <span className="text-ink-dim">· Tranco top {fmt(REPORT.scanned)}</span></>}>
        <div className="max-w-3xl">
          <h1 className={HERO_TITLE}>
            <RiseText parts={[["State of ", "text-hero"], ["email security", "text-gradient"], [" 2026", "text-hero"]]} />
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-muted">
            We checked the {fmt(REPORT.scanned)} most popular domains on the web: can an attacker send email in their name, and is their mail protected on the way? {fmt(REPORT.mailDomains)} of them receive email. Here is how they did.
          </p>
        </div>
      </PageHero>

      <section aria-label="Headline numbers" className="mt-10 grid gap-4 md:grid-cols-3">
        {HEADLINES.map((h, i) => (
          <Reveal key={h.label} delay={i * 0.06}>
            <Card className="h-full p-6">
              <p className="font-display text-[clamp(2.6rem,2rem+2vw,3.6rem)] font-extrabold leading-none tracking-[-0.03em] text-white">
                <CountUp value={h.value} decimals={1} />%
              </p>
              <p className="mt-2 text-[15px] font-semibold text-white">{h.label}</p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{h.note}</p>
            </Card>
          </Reveal>
        ))}
      </section>

      <div className="mt-6 flex flex-col gap-6">
        <PopularityChart />
        <DmarcChart />
        <ExtrasChart />
      </div>

      <section className="mt-16" aria-labelledby="mistakes">
        <h2 id="mistakes" className="font-display text-[clamp(1.5rem,1rem+1.6vw,2.4rem)] font-bold tracking-[-0.025em] text-white">The mistakes we kept finding</h2>
        <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-muted">Counts across all {fmt(REPORT.answered)} domains that answered. Each one quietly switches protection off.</p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MISTAKES.map((m, i) => (
            <Reveal key={m.title} delay={(i % 3) * 0.05}>
              <Card className="h-full p-5">
                <p className="font-mono text-[22px] font-semibold tabular-nums text-white">{fmt(m.count)}</p>
                <p className="mt-1 text-[15px] font-semibold text-white">{m.title}</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">{m.body}</p>
              </Card>
            </Reveal>
          ))}
        </ul>
      </section>

      <section className="mt-16 grid gap-6 lg:grid-cols-[1.2fr_1fr]" aria-labelledby="method">
        <Card className="p-6 sm:p-7">
          <h2 id="method" className="flex items-center gap-2 font-display text-[1.4rem] font-bold tracking-[-0.02em] text-white">
            <FileText className="h-5 w-5 text-violet-soft" /> How we measured
          </h2>
          <ul className="mt-4 flex flex-col gap-3 text-[14px] leading-relaxed text-ink-muted">
            <li><span className="text-white">Domains:</span> the Tranco top {fmt(REPORT.scanned)}, a research list of the most visited sites. {fmt(REPORT.answered)} answered in DNS; {fmt(REPORT.mailDomains)} have a real mail server and are the "mail domains" above.</li>
            <li><span className="text-white">When:</span> {REPORT.scanDates}, with the same checks MailGuard runs on your domain, reading public DNS only.</li>
            <li><span className="text-white">Cross-checked:</span> on the top 10,000 we compared every result with checkdmarc, a widely used open-source checker. They agree on 98–99% of SPF, DMARC and mail-server facts. Every disagreement was reviewed by hand; five turned out to be MailGuard bugs, all fixed before this scan.</li>
            <li><span className="text-white">Limits:</span> DKIM is a lower bound, because keys live under names DNS can't list (another 18.9% of mail domains clearly have keys we couldn't name). 534 domains still had a DNS error on one check after a second pass.</li>
          </ul>
        </Card>
        <Card className="flex flex-col justify-between gap-6 p-6 sm:p-7">
          <div>
            <h2 className="font-display text-[1.4rem] font-bold tracking-[-0.02em] text-white">How does your domain compare?</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">Run the same checks on your own domain. Free, and it reads public DNS only.</p>
          </div>
          <DomainSearch size="md" showSamples={false} />
          <Link to="/learn/dmarc" className="inline-flex items-center gap-1.5 text-[13.5px] text-violet-soft hover:text-white">
            What DMARC is and how to enforce it <ArrowRight className="h-4 w-4" />
          </Link>
        </Card>
      </section>
    </div>
  );
}
