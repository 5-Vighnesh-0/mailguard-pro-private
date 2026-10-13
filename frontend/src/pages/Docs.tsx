import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { KeyRound, Timer } from "lucide-react";
import { useState } from "react";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import SectionRail from "../components/SectionRail";
import { Badge, Card, CopyButton, Reveal, RiseText, Tilt, Typewriter, pillSpring } from "../components/ui";
import heroPhoto from "../assets/pages/docs.webp";
import { usePageTitle } from "../lib/usePageTitle";

const ORIGIN = typeof window !== "undefined" ? window.location.origin : "https://your-host";

const ENDPOINTS = [
  { method: "GET", path: "/api/check/{domain}", auth: true, limit: "10 / min", desc: "Full SPF, DKIM, DMARC and MX assessment, plus a blocklist check, for automation and CI. Requires an API key pair." },
  { method: "POST", path: "/api/scan", auth: false, limit: "20 / min", desc: "Same assessment, used by the web app. Body: { \"domain\": \"example.com\", \"fresh\": false }." },
  { method: "POST", path: "/api/analyze-email", auth: false, limit: "20 / min", desc: "Rule-based triage of a raw RFC 5322 message (≤256 KB). Body: { \"raw_email\": \"…\" }. Not stored." },
  { method: "GET", path: "/api/benchmark", auth: false, limit: "30 / min", desc: "Live scores for the 20-domain benchmark cohort. Cached for 6 hours." },
  { method: "GET", path: "/api/propagation", auth: false, limit: "20 / min", desc: "One record (?domain=&record=spf|dmarc|mx|dkim|ns) across Google, Cloudflare, Quad9, OpenDNS and the authoritative server." },
  { method: "POST", path: "/api/monitor", auth: false, limit: "5 / min", desc: "Start monitoring: { \"domain\", \"email\" }. Sends a double-opt-in confirmation link." },
  { method: "GET", path: "/api/health", auth: false, limit: "—", desc: "Liveness probe, including which DNS resolvers are in use and any benched as unhealthy. Add ?deep=1 to also check the database, Redis and email (ok / off / error)." },
  { method: "GET", path: "/api/ready", auth: false, limit: "—", desc: "Readiness: DNS, Redis (if configured) and the monitoring database. 503 when degraded." },
  { method: "GET", path: "/api/metrics", auth: true, limit: "—", desc: "Prometheus metrics. Send Authorization: Bearer $METRICS_TOKEN (localhost only when unset)." },
];

const SNIPPETS = {
  curl: `curl -s \\
  -H "X-API-Key: $MAILGUARD_KEY" \\
  -H "X-API-Secret: $MAILGUARD_SECRET" \\
  ${ORIGIN}/api/check/example.com | jq '.overall'`,
  python: `import os, requests

r = requests.get(
    "${ORIGIN}/api/check/example.com",
    headers={
        "X-API-Key": os.environ["MAILGUARD_KEY"],
        "X-API-Secret": os.environ["MAILGUARD_SECRET"],
    },
    timeout=30,
)
r.raise_for_status()
report = r.json()
print(report["overall"]["overall_score"], report["overall"]["grade"])`,
  ci: `# Fail the pipeline if the domain drops below grade B
score=$(curl -sf -H "X-API-Key: $MAILGUARD_KEY" -H "X-API-Secret: $MAILGUARD_SECRET" \\
  ${ORIGIN}/api/check/example.com | jq '.overall.overall_score')
[ "$score" -ge 80 ] || { echo "Email auth score $score < 80"; exit 1; }`,
};

const RESPONSE = `{
  "domain": "example.com",
  "analysis_time": 1.84,
  "scanned_at": 1758790000,
  "cached": false,
  "overall": {
    "overall_score": 72,
    "grade": "C",
    "components": { "spf": { "score": 30, "max_score": 40, "percentage": 75.0 }, "…": {} }
  },
  "results": {
    "spf":   { "exists": true, "raw_record": "v=spf1 …", "analysis": { "lookup_count": 6 }, "issues": [], "score": 30, "max_score": 40 },
    "dkim":  { "…": "…" }, "dmarc": { "…": "…" }, "mx": { "…": "…" },
    "blacklist": { "…": "…" }
  },
  "recommendations": [
    { "priority": 1, "severity": "medium", "source": "dmarc", "issue_type": "weak_policy",
      "description": "DMARC policy is 'quarantine' — consider 'reject'.", "fix": "Move to p=reject", "effort": "easy" }
  ],
  "rollout_plan": [ { "phase": 1, "action": "Stay at p=quarantine for 2-4 weeks", "goal": "…" } ],
  "severity_counts": { "critical": 0, "high": 0, "medium": 3, "low": 2 }
}`;

const TABS = ["curl", "python", "ci"] as const;

export default function Docs() {
  usePageTitle("API");
  const [tab, setTab] = useState<keyof typeof SNIPPETS>("curl");
  const [dir, setDir] = useState(1);
  const reduce = useReducedMotion();
  const pick = (k: (typeof TABS)[number]) => {
    setDir(TABS.indexOf(k) >= TABS.indexOf(tab) ? 1 : -1);
    setTab(k);
  };

  return (
    <div className="mx-auto max-w-[1100px] px-4 sm:px-6">
      <SectionRail
        items={[
          { label: "Authentication", target: "#docs-auth" },
          { label: "Endpoints", target: "#docs-endpoints" },
          { label: "Examples", target: "#docs-examples" },
          { label: "Response shape", target: "#docs-response" },
        ]}
      />
      {/* Keyboard photo stays blurred and dim, so its key legends never read as text */}
      <PageHero photo={heroPhoto} position="70% 60%" blur={4} opacity={0.4} eyebrow="REST · JSON">
        <h1 className={HERO_TITLE}>
          <RiseText parts={[["MailGuard ", "text-hero"], ["API", "text-gradient"]]} />
        </h1>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-muted">Run the same assessment as the web app from scripts, CI pipelines or monitoring. Every response is JSON.</p>
      </PageHero>

      <div id="docs-auth" className="grid gap-4 md:grid-cols-2">
        <Reveal>
          <Card className="h-full p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.02em] text-white">
              <KeyRound className="h-5 w-5 text-violet-soft" /> Authentication
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">
              Send both headers on <code className="font-mono text-sky-soft">/api/check</code>. Keys are configured on the server via the <code className="font-mono text-sky-soft">API_KEYS</code> environment variable as{" "}
              <code className="font-mono text-sky-soft">key:secret</code> pairs, comma-separated.
            </p>
            <pre className="code-shell mt-4 p-3 font-mono text-[12.5px] text-ink">
              X-API-Key: your-key{"\n"}X-API-Secret: your-secret
            </pre>
            <p className="mt-3 text-[12.5px] text-ink-dim">
              Store secrets hashed: <code className="font-mono text-sky-soft">API_KEYS=ci:sha256:&lt;sha256 of secret&gt;</code>, so the real secret never sits in the server environment.
            </p>
          </Card>
        </Reveal>
        <Reveal delay={0.06}>
          <Card className="h-full p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.02em] text-white">
              <Timer className="h-5 w-5 text-pink-soft" /> Limits &amp; caching
            </h2>
            <ul className="mt-2 flex flex-col gap-2 text-[13.5px] text-ink-muted">
              <li>• Per-IP rate limits are listed per endpoint below. Exceeding them returns 429.</li>
              <li>• Each domain can be freshly scanned 5 times per 5 minutes.</li>
              <li>
                • Results are cached for 5 minutes. Cached responses have <code className="font-mono text-sky-soft">"cached": true</code>.
              </li>
            </ul>
          </Card>
        </Reveal>
      </div>

      <Reveal className="mt-10">
        <h2 id="docs-endpoints" className="font-display text-[clamp(1.6rem,1.2rem+1.2vw,2.2rem)] font-extrabold tracking-[-0.025em] text-white">Endpoints</h2>
        <div className="mt-4 flex flex-col gap-2">
          {ENDPOINTS.map((e) => (
            <Tilt key={e.path} max={2.5}>
              <Card className="flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
                <div className="flex shrink-0 items-center gap-3 sm:w-[300px]">
                  <Badge tone={e.method === "GET" ? "info" : "pink"}>{e.method}</Badge>
                  <code className="font-mono text-[13.5px] text-white">{e.path}</code>
                </div>
                <p className="flex-1 text-[13px] text-ink-muted">{e.desc}</p>
                <div className="flex shrink-0 gap-2">
                  {e.auth && <Badge tone="violet">API key</Badge>}
                  <Badge tone="neutral">{e.limit}</Badge>
                </div>
              </Card>
            </Tilt>
          ))}
        </div>
      </Reveal>

      <Reveal className="mt-10">
        <Card id="docs-examples" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] px-4 py-3">
            <div className="flex gap-1">
              {TABS.map((k) => (
                <button key={k} onClick={() => pick(k)} className={`press relative rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${tab === k ? "text-white" : "text-ink-muted hover:text-white"}`}>
                  {tab === k && <motion.span layoutId="docs-tab" className="seg-pill absolute inset-0 rounded-lg" transition={pillSpring} />}
                  <span className="relative">{k === "ci" ? "CI gate" : k === "python" ? "Python" : "cURL"}</span>
                </button>
              ))}
            </div>
            <CopyButton text={SNIPPETS[tab]} />
          </div>
          <div className="overflow-hidden">
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.pre
                key={tab}
                custom={dir}
                variants={{ out: (d: number) => ({ x: -28 * d, opacity: 0 }), in: { x: 0, opacity: 1 }, enter: (d: number) => ({ x: 28 * d, opacity: 0 }) }}
                initial="enter"
                animate="in"
                exit="out"
                transition={{ duration: reduce ? 0 : 0.18, ease: "easeOut" }}
                className="code-block scrollbar-thin overflow-x-auto p-5 font-mono text-[12.5px] leading-6 text-sky-soft"
              >
                {tab === "curl" ? <Typewriter text={SNIPPETS.curl} cps={90} /> : SNIPPETS[tab]}
              </motion.pre>
            </AnimatePresence>
          </div>
        </Card>
      </Reveal>

      <Reveal className="mt-10">
        <div className="flex items-center justify-between">
          <h2 id="docs-response" className="font-display text-[clamp(1.6rem,1.2rem+1.2vw,2.2rem)] font-extrabold tracking-[-0.025em] text-white">Response shape</h2>
          <CopyButton text={RESPONSE} />
        </div>
        <pre className="code-shell scrollbar-thin mt-4 overflow-x-auto p-5 font-mono text-[12px] leading-5 text-ink-muted">{RESPONSE}</pre>
        <p className="mt-4 text-[13px] text-ink-dim">
          Errors return <code className="font-mono text-sky-soft">{`{ "error": "message" }`}</code> with status 400 (invalid domain), 401 (bad credentials), 413 (body too large), 429 (rate limited) or 500.
        </p>
      </Reveal>
    </div>
  );
}
