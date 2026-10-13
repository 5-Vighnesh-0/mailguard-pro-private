import { ArrowRight, Globe, History, Loader2, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { looksLikeDomain, normalizeDomain } from "../lib/api";
import { magnetic as magneticAttrs } from "../lib/stringTune";
import Turnstile from "./Turnstile";

export const SAMPLE_DOMAINS = ["github.com", "stripe.com", "paypal.com", "amazon.com"];

const RECENT_KEY = "mg-recent-domains";

function loadRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((d) => typeof d === "string" && looksLikeDomain(d)).slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* storage blocked */
  }
}

export default function DomainSearch({
  autoFocus = false,
  onSubmitted,
  size = "lg",
  showSamples = true,
  magnetic = false,
}: {
  autoFocus?: boolean;
  onSubmitted?: () => void;
  size?: "lg" | "md";
  showSamples?: boolean;
  /** Button drifts toward a nearby cursor (StringTune). */
  magnetic?: boolean;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState(loadRecent);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  // Show what will actually be scanned when the input gets rewritten
  // (pasted URL, email address, www. prefix, uppercase).
  const normalized = normalizeDomain(value);
  const preview = normalized && normalized !== value.trim() && looksLikeDomain(normalized) ? normalized : null;

  const clear = () => {
    setValue("");
    setError(null);
    inputRef.current?.focus();
  };

  const removeRecent = (d: string) => {
    const next = recent.filter((r) => r !== d);
    setRecent(next);
    saveRecent(next);
  };

  // Speeds up the search beam (.is-typing) for ~600ms after each keystroke
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(typingTimer.current), []);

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
    saveRecent([d, ...recent.filter((r) => r !== d)].slice(0, 5));
    onSubmitted?.();
    navigate(`/results/${encodeURIComponent(d)}`);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    go(value);
  };

  const h = size === "lg" ? "h-[60px]" : "h-12";

  return (
    <div className="w-full">
      <form onSubmit={onSubmit} noValidate className={`search-shell ${error ? "is-error" : ""} ${typing ? "is-typing" : ""}`}>
        <div className={`search-inner ${h}`}>
          <Globe aria-hidden className="ml-3 h-[18px] w-[18px] shrink-0 text-violet-soft/70" />
          <label className="min-w-0 flex-1">
            <span className="sr-only">Domain name</span>
            <input
              ref={inputRef}
              autoFocus={autoFocus}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setTyping(true);
                clearTimeout(typingTimer.current);
                typingTimer.current = setTimeout(() => setTyping(false), 600);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" && value) {
                  e.preventDefault();
                  clear();
                }
              }}
              placeholder="yourcompany.com"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              inputMode="url"
              aria-invalid={!!error}
              aria-describedby={error ? "domain-error" : preview ? "domain-preview" : undefined}
              className="h-full w-full bg-transparent font-mono text-[15px] text-ink outline-none placeholder:text-ink-dim sm:text-[16px]"
            />
          </label>
          {value && (
            <button
              type="button"
              aria-label="Clear"
              onClick={clear}
              className="shrink-0 rounded-full p-1.5 text-ink-dim hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            {...(magnetic && magneticAttrs)}
            className="btn btn-primary btn-magnetic h-full shrink-0 rounded-xl px-4 text-[15px] sm:px-6"
          >
            <span className="btn-magnetic-label">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Analyze<span className="hidden sm:inline"> domain</span>
              <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>
      </form>
      <Turnstile className="mt-3" />
      {!error && preview && (
        <p id="domain-preview" className="mt-2 text-sm text-ink-dim">
          Will scan <span className="font-mono text-violet-soft">{preview}</span>
        </p>
      )}
      {error && (
        <motion.p id="domain-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 text-sm text-fail-ink" role="alert">
          {error}
        </motion.p>
      )}
      {showSamples && recent.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] tracking-wider text-ink-dim">
            <History className="h-3 w-3" /> Recent:
          </span>
          {recent.map((d) => (
            <span
              key={d}
              className="group inline-flex items-center rounded-md border border-white/[0.06] bg-white/[0.04] font-mono text-xs text-ink-muted transition-colors hover:border-violet/40"
            >
              <button type="button" onClick={() => go(d)} className="py-0.5 pl-2 pr-1 hover:text-white">
                {d}
              </button>
              <button
                type="button"
                aria-label={`Remove ${d} from recent`}
                onClick={() => removeRecent(d)}
                className="py-0.5 pr-1.5 text-ink-dim hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {showSamples && recent.length === 0 && (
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
