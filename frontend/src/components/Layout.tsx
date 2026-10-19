import { AnimatePresence, motion, useScroll, useSpring } from "motion/react";
import { ArrowUp, Menu, X, Zap } from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import DomainSearch from "./DomainSearch";
import Marquee from "./Marquee";
import { Logo } from "./Logo";
import { scrollToY, useLenis } from "./SmoothScroll";
import { pillSpring } from "./ui";

const NAV = [
  { to: "/", label: "Analyze", match: (p: string) => p === "/" || p.startsWith("/results") },
  { to: "/message", label: "Message Check", match: (p: string) => p.startsWith("/message") },
  { to: "/reports", label: "Reports", match: (p: string) => p.startsWith("/reports") },
  { to: "/benchmark", label: "Benchmark", match: (p: string) => p.startsWith("/benchmark") },
  { to: "/compare", label: "Compare", match: (p: string) => p.startsWith("/compare") },
  { to: "/learn", label: "Learn", match: (p: string) => p.startsWith("/learn") },
  { to: "/docs", label: "API", match: (p: string) => p.startsWith("/docs") },
];

function QuickScan({ open, onClose }: { open: boolean; onClose: () => void }) {
  const lenis = useLenis();
  useEffect(() => {
    if (!lenis) return;
    if (open) lenis.stop();
    else lenis.start();
  }, [open, lenis]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-start justify-center bg-black/50 px-4 pt-[18vh] backdrop-blur-sm supports-[height:1svh]:pt-[18svh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Quick scan"
            className="glass-overlay w-full max-w-xl rounded-2xl p-5"
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="label-tech text-violet-soft">Quick scan</span>
              <kbd className="rounded border border-white/10 px-1.5 font-mono text-[10px] text-ink-dim">ESC</kbd>
            </div>
            <DomainSearch autoFocus size="md" onSubmitted={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Thin gradient bar under the header tracking how far down the page you are. */
function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-gradient-to-r from-violet via-violet-soft to-pink shadow-[0_0_10px_rgb(123_92_255_/_0.6)]"
      style={{ scaleX }}
    />
  );
}

function BackToTop() {
  const lenis = useLenis();
  const [show, setShow] = useState(false);
  useEffect(() => {
    // Phones have no free margin, so a resting button would sit on content (copy buttons, links):
    // there it only appears while you scroll back up, and steps aside once scrolling stops.
    const phone = window.matchMedia("(max-width: 639px)");
    let lastY = window.scrollY;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const y = window.scrollY;
      const far = y > window.innerHeight * 1.2;
      if (!phone.matches) setShow(far);
      else {
        setShow(far && y < lastY);
        clearTimeout(idle);
        idle = setTimeout(() => setShow(false), 1500);
      }
      lastY = y;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(idle);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return (
    <AnimatePresence>
      {show && (
        <motion.button
          aria-label="Back to top"
          onClick={() => scrollToY(lenis, 0)}
          initial={{ opacity: 0, y: 16, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.8 }}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.92 }}
          transition={{ type: "spring", stiffness: 380, damping: 26 }}
          className="glass-overlay fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-[calc(1.5rem+env(safe-area-inset-right))] z-40 print:hidden grid h-11 w-11 place-items-center rounded-full text-violet-soft hover:text-white"
        >
          <ArrowUp className="h-[18px] w-[18px]" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function Nav() {
  const { pathname } = useLocation();
  const [scanOpen, setScanOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setScanOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <>
      <header
        // Nearly opaque instead of backdrop-blur: a blur re-renders whatever moves under the bar every
        // frame (the Home story's photos and beams), which made scrolling lag; at 90% dark it looks the same
        className={`sticky top-0 z-50 print:hidden transition-[background-color,border-color] duration-300 ${
          scrolled || menuOpen ? "border-b border-white/[0.06] bg-void/90" : "border-b border-transparent"
        }`}
      >
        <div
          // Full browser width at every size: logo pinned left, actions pinned
          // right, and the 1fr | auto | 1fr grid keeps the nav exactly centred
          className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 transition-[height] duration-500 ease-out-expo sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-8 2xl:px-10 ${
            scrolled ? "h-14" : "h-16"
          }`}
        >
          <Link to="/" aria-label="MailGuard Pro home" className="min-w-0 justify-self-start">
            <Logo />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {NAV.map((item) => {
              const active = item.match(pathname);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`relative rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors ${active ? "text-white" : "nav-link text-ink-muted hover:text-white"}`}
                >
                  {active && (
                    // One plate slides between items, carrying the signal tick under the label
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-lg border border-white/12 bg-white/[0.08] shadow-[inset_0_1px_0_rgb(255_255_255_/_0.1)]"
                      transition={pillSpring}
                    >
                      <span className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-signal shadow-[0_0_10px_rgb(212_255_63_/_0.7)]" />
                    </motion.span>
                  )}
                  <span className="relative">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 justify-self-end">
            <button onClick={() => setScanOpen(true)} className="btn btn-secondary h-9 px-3.5 text-[13px]" aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}>
              <Zap className="h-4 w-4 text-violet-soft" />
              <span className="hidden sm:inline">Quick Scan</span>
              <kbd className="ml-1 hidden rounded border border-white/10 px-1 font-mono text-[10px] text-ink-dim xl:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
            </button>
            <button
              className="btn btn-secondary h-9 w-9 lg:hidden"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {/* the two icons trade places with a quarter turn */}
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={menuOpen ? "x" : "menu"}
                  className="inline-flex"
                  initial={{ opacity: 0, rotate: -90, scale: 0.6 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 90, scale: 0.6, transition: { duration: 0.12 } }}
                  transition={{ type: "spring", stiffness: 500, damping: 26 }}
                >
                  {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              aria-label="Mobile"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden lg:hidden"
            >
              <div className="flex flex-col gap-1 px-4 pb-4">
                {NAV.map((item, i) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    style={{ "--i": i } as CSSProperties}
                    className={`menu-item-in rounded-lg px-3 py-2.5 font-display text-[17px] font-bold ${item.match(pathname) ? "bg-white/[0.07] text-white" : "text-ink-muted"}`}
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
        <ScrollProgress />
      </header>
      <QuickScan open={scanOpen} onClose={() => setScanOpen(false)} />
      <BackToTop />
    </>
  );
}

const TICKER = [
  ["SPF", "RFC 7208"],
  ["DKIM", "RFC 6376"],
  ["DMARC", "RFC 7489"],
  ["MX", "RFC 5321"],
  ["DNSBL", "RFC 5782"],
];

function Footer() {
  return (
    <footer className="mt-24 print:hidden border-t border-white/[0.06] bg-void/60 backdrop-blur-md">
      {/* The standards every scan is checked against, as a slow ticker */}
      <Marquee className="border-b border-white/[0.06] py-6 lg:py-8">
        <ul aria-label="Standards MailGuard checks" className="flex items-center">
          {TICKER.map(([name, rfc]) => (
            <li key={name} className="flex items-center gap-4 px-6 lg:gap-6 lg:px-10">
              <span className="display-wide font-display text-[clamp(2.2rem,1.2rem+4vw,5rem)] font-extrabold leading-none tracking-[-0.03em] text-white">{name}</span>
              <span className="font-mono text-[12px] text-violet-soft lg:text-[13px]">{rfc}</span>
              <span aria-hidden className="ml-4 h-2.5 w-2.5 rotate-45 bg-signal lg:ml-6" />
            </li>
          ))}
        </ul>
      </Marquee>
      <div className="flex w-full flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8 2xl:px-10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
          <Logo compact />
          <span className="label-tech text-ink-dim">Email authentication analyzer</span>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-dim" aria-label="Footer">
          <Link className="link-draw hover:text-white" to="/learn">Learn</Link>
          <Link className="link-draw hover:text-white" to="/benchmark">Benchmark</Link>
          <Link className="link-draw hover:text-white" to="/state-of-email-security">State of email security</Link>
          <Link className="link-draw hover:text-white" to="/docs">API</Link>
          <Link className="link-draw hover:text-white" to="/privacy">Privacy</Link>
          <Link className="link-draw hover:text-white" to="/terms">Terms</Link>
          <a className="link-draw hover:text-white" href="https://www.rfc-editor.org/rfc/rfc7489" target="_blank" rel="noreferrer">RFC 7489</a>
        </nav>
        <p className="text-[12px] text-ink-dim">
          © {new Date().getFullYear()} MailGuard Pro · Reads public DNS only
        </p>
      </div>
    </footer>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    // print:block: Firefox ignores forced page breaks (the PDF report's) inside a flex layout
    <div className="flex min-h-dvh flex-col print:block">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-violet focus:px-3 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <Nav />
      {/* clip (not hidden) so sideways reveals never cause horizontal scroll, and sticky still works */}
      <main id="main" className="flex-1 overflow-x-clip">
        {children}
      </main>
      <Footer />
    </div>
  );
}
