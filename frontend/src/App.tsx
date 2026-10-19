import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary";
import Layout from "./components/Layout";
import ShaderBackground from "./components/ShaderBackground";
import SmoothScroll, { scrollToY, useLenis } from "./components/SmoothScroll";
import { ToastProvider } from "./components/ui";
import { trackView } from "./lib/usage";
import Home from "./pages/Home";

// After a redeploy, an open tab may request chunk names that no longer exist.
// Reload once to pick up the new build instead of showing a blank page.
function lazyPage<T extends ComponentType>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().then((m) => {
      try {
        sessionStorage.removeItem("mg-chunk-reload");
      } catch {
        /* storage blocked */
      }
      return m;
    }).catch((err) => {
      try {
        if (!sessionStorage.getItem("mg-chunk-reload")) {
          sessionStorage.setItem("mg-chunk-reload", "1");
          window.location.reload();
          return new Promise<never>(() => {});
        }
      } catch {
        /* storage blocked: fall through to the error boundary */
      }
      throw err;
    }),
  );
}

const loaders = {
  results: () => import("./pages/Results"),
  message: () => import("./pages/MessageCheck"),
  verdict: () => import("./pages/Verdict"),
  reports: () => import("./pages/DmarcReports"),
  reportInbox: () => import("./pages/ReportInbox"),
  benchmark: () => import("./pages/Benchmark"),
  stateOfEmail: () => import("./pages/StateOfEmail"),
  compare: () => import("./pages/Compare"),
  learn: () => import("./pages/Learn"),
  docs: () => import("./pages/Docs"),
  monitor: () => import("./pages/Monitor"),
  legal: () => import("./pages/Legal"),
  notFound: () => import("./pages/NotFound"),
};

const Results = lazyPage(loaders.results);
const MessageCheck = lazyPage(loaders.message);
const Verdict = lazyPage(loaders.verdict);
const DmarcReports = lazyPage(loaders.reports);
const ReportInbox = lazyPage(loaders.reportInbox);
const Benchmark = lazyPage(loaders.benchmark);
const StateOfEmail = lazyPage(loaders.stateOfEmail);
const Compare = lazyPage(loaders.compare);
const Learn = lazyPage(loaders.learn);
const Docs = lazyPage(loaders.docs);
const Monitor = lazyPage(loaders.monitor);
const Legal = lazyPage(loaders.legal);
const NotFound = lazyPage(loaders.notFound);

// Fetch every page chunk once the browser is idle, so navigating never waits
// on the network (no spinner flash mid-transition).
function usePrefetchPages() {
  useEffect(() => {
    const run = () => Object.values(loaders).forEach((load) => load().catch(() => {}));
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(run, { timeout: 3000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(run, 1500);
    return () => clearTimeout(id);
  }, []);
}

// 0 = violet-led aurora, 1 = pink-led. Eased in the shader on navigation.
function accentFor(path: string) {
  if (path.startsWith("/message")) return 1;
  if (path.startsWith("/compare")) return 0.6;
  if (path.startsWith("/benchmark")) return 0.35;
  if (path.startsWith("/learn")) return 0.15;
  return 0;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  const lenis = useLenis();
  const section = pathname.split("/")[1];
  // Switching protocols inside /learn keeps your place; new pages start at the top.
  useEffect(() => {
    scrollToY(lenis, 0, { immediate: true });
  }, [section, section === "learn" ? "" : pathname]); // lenis intentionally omitted
  return null;
}

function PageFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-violet-soft" />
    </div>
  );
}

export default function App() {
  const location = useLocation();
  usePrefetchPages();
  useEffect(() => trackView(location.pathname), [location.pathname]);
  // Results for different domains share one page instance key so rescans don't remount.
  const key = location.pathname.split("/")[1] || "home";

  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll>
      <ToastProvider>
        <ShaderBackground accent={accentFor(location.pathname)} />
        <ScrollToTop />
        <Layout>
          <AnimatePresence mode="wait">
            <motion.div
              key={key}
              // Opacity + transform only: both run on the compositor. A filter
              // blur here re-rasterised the whole page (and every glass card's
              // backdrop-filter) each frame, which is what dropped frames.
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } }}
              exit={{ opacity: 0, y: -12, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
            >
              <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<PageFallback />}>
                <Routes location={location}>
                  <Route path="/" element={<Home />} />
                  <Route path="/results/:domain" element={<Results />} />
                  <Route path="/message" element={<MessageCheck />} />
                  <Route path="/message/verdict" element={<Verdict />} />
                  <Route path="/reports" element={<DmarcReports />} />
                  <Route path="/reports/inbox/:token" element={<ReportInbox />} />
                  <Route path="/benchmark" element={<Benchmark />} />
                  <Route path="/state-of-email-security" element={<StateOfEmail />} />
                  <Route path="/compare" element={<Compare />} />
                  <Route path="/learn" element={<Learn />} />
                  <Route path="/learn/:protocol" element={<Learn />} />
                  <Route path="/docs" element={<Docs />} />
                  <Route path="/monitor/:token" element={<Monitor />} />
                  <Route path="/privacy" element={<Legal />} />
                  <Route path="/terms" element={<Legal />} />
                  <Route path="/security" element={<Legal />} />
                  {/* Old Flask template URLs */}
                  <Route path="/validate" element={<Navigate to="/benchmark" replace />} />
                  <Route path="/email-analyzer" element={<Navigate to="/message" replace />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </Layout>
      </ToastProvider>
      </SmoothScroll>
    </MotionConfig>
  );
}
