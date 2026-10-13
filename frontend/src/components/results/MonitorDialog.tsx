import { AnimatePresence, motion } from "motion/react";
import { BellRing, CheckCircle2, Loader2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { api, ApiError } from "../../lib/api";
import { useLenis } from "../SmoothScroll";

export default function MonitorDialog({ domain, open, onClose }: { domain: string; open: boolean; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const lenis = useLenis();

  useEffect(() => {
    if (!open) return;
    lenis?.stop();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      lenis?.start();
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, lenis]);

  useEffect(() => {
    if (open) {
      setState("idle");
      setError(null);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState("sending");
    setError(null);
    try {
      await api.monitorSubscribe(domain, email);
      setState("sent");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't start monitoring.");
      setState("idle");
    }
  };

  // Portal to <body>: rendered inside the glass header, Firefox confines a
  // position:fixed overlay to the card's box (backdrop-filter makes it the containing block)
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/55 px-4 pt-[16vh] backdrop-blur-sm supports-[height:1svh]:pt-[16svh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="monitor-title"
            className="glass-overlay w-full max-w-md rounded-2xl p-6"
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet/15 text-violet-soft">
                <BellRing className="h-5 w-5" />
              </span>
              <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-ink-dim hover:bg-white/5 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <h2 id="monitor-title" className="mt-4 font-display text-xl font-semibold text-white">
              Monitor {domain}
            </h2>
            {state === "sent" ? (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
                <p className="flex items-start gap-2 text-[14px] text-ink">
                  <motion.span className="mt-0.5 inline-flex shrink-0" initial={{ scale: 0.3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 460, damping: 14, delay: 0.08 }}>
                    <CheckCircle2 className="h-5 w-5 text-pass" />
                  </motion.span>
                  Check your inbox. We sent a confirmation link. Monitoring starts once you click it.
                </p>
                <button onClick={onClose} className="btn btn-secondary mt-5 h-10 w-full text-[13px]">
                  Done
                </button>
              </motion.div>
            ) : (
              <form onSubmit={submit}>
                <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">
                  We'll re-scan it every day and email you if SPF, DKIM, DMARC, MX or blocklist status changes, whether it's a mistake or an attacker.
                </p>
                <label className="mt-5 block">
                  <span className="label-tech text-ink-dim">Email for alerts</span>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="input mt-2 h-11 px-3 text-[14px]"
                  />
                </label>
                {error && <p className="mt-2 text-[13px] text-fail-ink">{error}</p>}
                <button disabled={state === "sending"} aria-busy={state === "sending"} className="btn btn-primary mt-4 h-11 w-full text-[14px]">
                  {state === "sending" && <Loader2 className="h-4 w-4 animate-spin" />} Send confirmation link
                </button>
                <p className="mt-3 text-[11.5px] text-ink-dim">Up to 3 domains per address. Nothing is sent until you confirm, and every email has a link to stop.</p>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
