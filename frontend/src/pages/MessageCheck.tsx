import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, ChevronDown, ClipboardPaste, Eraser, FileUp, HelpCircle, Loader2, Lock, ShieldCheck, ShieldOff, Zap } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Reveal, RiseText, Tilt } from "../components/ui";
import { HEADER_HELP, SAMPLE_PHISH, SAMPLES } from "../data/samples";
import { api, ApiError } from "../lib/api";
import { magnetic } from "../lib/stringTune";
import { usePageTitle } from "../lib/usePageTitle";

const MAX_BYTES = 256 * 1024;

export default function MessageCheck() {
  usePageTitle("Message check");
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Each click loads the next sample, so repeated clicks show different verdicts
  const [sampleIdx, setSampleIdx] = useState(0);
  const nextSample = SAMPLES[sampleIdx];
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const navigate = useNavigate();
  const reduce = useReducedMotion();

  const lines = raw ? raw.split("\n").length : 0;
  const bytes = new Blob([raw]).size;
  const tooBig = bytes > MAX_BYTES;

  const loadFile = (file: File) => {
    if (!/\.(eml|txt)$/i.test(file.name) && file.type && !file.type.startsWith("text/") && file.type !== "message/rfc822") {
      setError("Only .eml or .txt files can be read. For Outlook .msg files, copy the message source instead.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("That file is larger than 256 KB. Paste just the headers instead.");
      return;
    }
    file.text().then((t) => {
      setRaw(t);
      setError(null);
    });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) loadFile(f);
  };

  const analyze = async () => {
    if (raw.trim().length < 10) {
      setError("Paste the full raw message, including headers.");
      taRef.current?.focus();
      return;
    }
    if (tooBig) {
      setError("Message is larger than 256 KB. Paste the headers only.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.analyzeEmail(raw);
      navigate("/message/verdict", { state: { result } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Analysis failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 pt-10 sm:px-6 lg:px-12">
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <motion.span
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 label-tech text-violet-soft"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-violet" /> Not stored · Header heuristics · Instant verdict
          </motion.span>
          <h1 className="split-rise mt-5 font-display text-[40px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[52px]">
            <RiseText by="char" flip parts={[["Check a ", "text-hero"], ["suspicious message", "text-gradient"]]} />
          </h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="mt-4 text-[16px] leading-relaxed text-ink-muted">
            Paste the full raw source, including headers. The message is analyzed in memory and thrown away. We don't store or log it.
          </motion.p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn btn-glass h-10 px-4 text-[13px]"
            title={nextSample.hint}
            onClick={() => {
              setRaw(nextSample.raw);
              setError(null);
              setSampleIdx((i) => (i + 1) % SAMPLES.length);
            }}
          >
            <Zap className="h-4 w-4 text-pink-soft" /> Load sample: {nextSample.label}
          </button>
          <button className="btn btn-glass h-10 px-4 text-[13px]" onClick={() => setHelpOpen((v) => !v)} aria-expanded={helpOpen}>
            <HelpCircle className="h-4 w-4 text-violet-soft" /> How do I get raw headers?
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${helpOpen ? "rotate-180" : ""}`} />
          </button>
        </div>
      </section>

      <AnimatePresence>
        {helpOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-5">
              {HEADER_HELP.map((h) => (
                <div key={h.client} className="glass rounded-2xl p-4">
                  <p className="font-display text-[14px] font-semibold text-white">{h.client}</p>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">{h.steps}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}>
        <Tilt max={2}>
        <Card className="mt-8 p-4 sm:p-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-md bg-violet/15 px-2 py-1 label-tech text-violet-soft">
                <span className="h-1.5 w-1.5 rounded-full bg-violet" /> Raw RFC 5322 message
              </span>
              <span className={`font-mono text-[11px] ${tooBig ? "text-fail-ink" : "text-ink-dim"}`}>
                {lines} lines · {(bytes / 1024).toFixed(2)} KB
              </span>
            </div>
            <div className="flex gap-2">
              <button className="btn h-8 rounded-md px-2.5 text-[12px] text-ink-dim hover:bg-white/5 hover:text-white" onClick={() => setRaw("")} disabled={!raw}>
                <Eraser className="h-3.5 w-3.5" /> Clear
              </button>
              <button
                className="btn btn-glass h-8 rounded-md px-2.5 text-[12px]"
                onClick={async () => {
                  try {
                    setRaw(await navigator.clipboard.readText());
                  } catch {
                    taRef.current?.focus();
                    setError("Clipboard access was blocked. Press Ctrl+V / ⌘V in the box instead.");
                  }
                }}
              >
                <ClipboardPaste className="h-3.5 w-3.5" /> Paste from clipboard
              </button>
            </div>
          </div>

          <div
            className={`relative overflow-hidden rounded-xl transition-shadow ${dragging ? "shadow-[0_0_0_2px_#6c63ff]" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <textarea
              ref={taRef}
              value={raw}
              onChange={(e) => {
                setRaw(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") analyze();
              }}
              spellCheck={false}
              aria-label="Raw email message"
              placeholder={SAMPLE_PHISH.split("\n").slice(0, 14).join("\n")}
              className="input scrollbar-thin min-h-[340px] resize-y rounded-xl bg-black/50 p-4 font-mono text-[13px] leading-[21px] placeholder:text-ink-dim/35"
            />
            {busy && !reduce && (
              <motion.div
                data-testid="scan-line"
                aria-hidden
                className="pointer-events-none absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-violet-soft to-transparent shadow-[0_0_18px_4px_rgb(108_99_255_/_0.6)] print:hidden"
                initial={{ top: "0%" }}
                animate={{ top: "100%" }}
                transition={{ duration: 1.1, ease: "easeInOut", repeat: Infinity }}
              />
            )}
          </div>

          {error && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role="alert" className="mt-3 text-[13px] text-fail-ink">
              {error}
            </motion.p>
          )}

          <div className="mt-4 flex flex-col gap-3 md:flex-row">
            <button
              onClick={() => fileRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-3.5 text-[13px] text-ink-muted transition-colors hover:border-violet/40 hover:text-white"
            >
              <FileUp className="h-4 w-4" /> Drop a <code className="font-mono text-violet-soft">.eml</code> or <code className="font-mono text-violet-soft">.txt</code> file here, or click to browse
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".eml,.txt,message/rfc822,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) loadFile(f);
                e.target.value = "";
              }}
            />
            <button onClick={analyze} disabled={busy} {...magnetic} className="btn btn-magnetic h-[52px] px-7 text-[15px] font-semibold text-white shadow-[0_0_28px_rgb(108_99_255_/_0.45)] [background:linear-gradient(120deg,#6c63ff,#8781ff_45%,#f472b6)] hover:brightness-110">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {busy ? "Analyzing…" : "Analyze message"}
              {!busy && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-2 text-right font-mono text-[11px] text-ink-dim">Ctrl/⌘ + Enter</p>
        </Card>
        </Tilt>
      </motion.div>

      <section className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Reveal from="left">
          <Card className="h-full p-6 sm:p-7">
            <h2 className="flex items-center gap-2 font-display text-[17px] font-semibold text-white">
              <ShieldCheck className="h-5 w-5 text-violet-soft" /> What we check
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
              This is rule-based triage, not a replacement for your mail filter or secure email gateway. Use it to decide whether a message needs a closer look.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {["SPF / DKIM / DMARC results", "Urgency & credential-lure keywords", "URL shorteners hiding links", "High-abuse top-level domains", "Sender domain reputation", "From vs Return-Path mismatch"].map((t, i) => (
                <div key={t} className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-black/25 px-3 py-2.5 font-mono text-[11.5px] tracking-wide text-ink">
                  <span className={`h-1.5 w-1.5 rounded-full ${i % 3 === 1 ? "bg-pink" : "bg-violet"}`} />
                  {t}
                </div>
              ))}
            </div>
          </Card>
        </Reveal>
        <Reveal delay={0.08} from="right">
          <Card className="h-full p-6 sm:p-7">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet/15 text-violet-soft">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-[17px] font-semibold text-white">Private by design</h2>
                <p className="label-tech mt-1 text-sky-soft">In memory only</p>
              </div>
            </div>
            <p className="mt-4 text-[14px] leading-relaxed text-ink-muted">
              The message is parsed in memory for this one request and never written to disk or logs. The verdict exists only in this browser tab.
            </p>
            <div className="mt-5 flex items-center justify-between border-t border-white/[0.06] pt-4 label-tech text-ink-dim">
              <span className="flex items-center gap-1.5">
                <ShieldOff className="h-3.5 w-3.5" /> Retention
              </span>
              <span className="text-white">None</span>
            </div>
          </Card>
        </Reveal>
      </section>
    </div>
  );
}
