import { ArrowRight, Globe, Loader2, X } from "lucide-react";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { looksLikeDomain, normalizeDomain } from "../lib/api";

export const SAMPLE_DOMAINS = ["github.com", "stripe.com", "paypal.com", "amazon.com"];

export default function DomainSearch({
  autoFocus = false,
  onSubmitted,
  size = "lg",
  showSamples = true,
}: {
  autoFocus?: boolean;
  onSubmitted?: () => void;
  size?: "lg" | "md";
  showSamples?: boolean;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const go = (raw: string) => {
    const d = normalizeDomain(raw);
    if (!d) {
      setError("Enter a domain to analyze, e.g. example.com");
      return;
    }
    if (!looksLikeDomain(d)) {
      setError(`"${d}" doesn't look like a domain. Try something like example.com`);
      return;
    }
    setError(null);
    setBusy(true);
    onSubmitted?.();
    navigate(`/results/${encodeURIComponent(d)}`);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    go(value);
  };

  const h = size === "lg" ? "h-[52px]" : "h-11";

  return (
    <div className="w-full">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row" noValidate>
        <label className="relative flex-1">
          <span className="sr-only">Domain name</span>
          <Globe className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-dim" />
          <input
            autoFocus={autoFocus}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder="yourcompany.com"
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            inputMode="url"
            aria-invalid={!!error}
            aria-describedby={error ? "domain-error" : undefined}
            className={`input ${h} pl-11 pr-10 font-mono text-[15px]`}
          />
          {value && (
            <button
              type="button"
              aria-label="Clear"
              onClick={() => setValue("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-dim hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        <button type="submit" disabled={busy} className={`btn btn-primary ${h} px-6 text-[15px]`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Analyze domain
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
      {error && (
        <motion.p id="domain-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 text-sm text-fail-ink" role="alert">
          {error}
        </motion.p>
      )}
      {showSamples && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] tracking-wider text-ink-dim">Try:</span>
          {SAMPLE_DOMAINS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => go(d)}
              className="rounded-md border border-white/[0.06] bg-white/[0.04] px-2 py-0.5 font-mono text-xs text-ink-muted transition-colors hover:border-violet/40 hover:text-white"
            >
              {d}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
