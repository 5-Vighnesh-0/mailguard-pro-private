import { useEffect, useRef } from "react";
import { setTurnstileSlot, TURNSTILE_ON } from "../lib/turnstile";

/** Where the bot-check widget sits on this page; it only becomes visible if Cloudflare asks for a click. Nothing when Turnstile is off. */
export default function Turnstile({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setTurnstileSlot(ref.current);
    return () => setTurnstileSlot(null);
  }, []);
  if (!TURNSTILE_ON) return null;
  return <div ref={ref} className={`empty:hidden print:hidden ${className}`} />;
}
