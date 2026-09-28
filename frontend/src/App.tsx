import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary";
import Layout from "./components/Layout";
import ShaderBackground from "./components/ShaderBackground";
import SmoothScroll, { scrollToY, useLenis } from "./components/SmoothScroll";
import { ToastProvider } from "./components/ui";
import Home from "./pages/Home";

// After a redeploy, an open tab may request chunk names that no longer exist.
// Reload once to pick up the new build instead of showing a blank page.
function lazyPage<T extends ComponentType>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((err) => {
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

const Results = lazyPage(() => import("./pages/Results"));
const MessageCheck = lazyPage(() => import("./pages/MessageCheck"));
const Verdict = lazyPage(() => import("./pages/Verdict"));
const Benchmark = lazyPage(() => import("./pages/Benchmark"));
const Compare = lazyPage(() => import("./pages/Compare"));
const Learn = lazyPage(() => import("./pages/Learn"));
const Docs = lazyPage(() => import("./pages/Docs"));
const Monitor = lazyPage(() => import("./pages/Monitor"));
const NotFound = lazyPage(() => import("./pages/NotFound"));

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
  useEffect(() => {
    try {
      sessionStorage.removeItem("mg-chunk-reload");
    } catch {
      /* storage blocked */
    }
  }, [location.pathname]);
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
              initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
              // filter must end as "none": any filter on an ancestor stops the
              // glass cards' backdrop-filter from blurring the shader behind them
              animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
              exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<PageFallback />}>
                <Routes location={location}>
                  <Route path="/" element={<Home />} />
                  <Route path="/results/:domain" element={<Results />} />
                  <Route path="/message" element={<MessageCheck />} />
                  <Route path="/message/verdict" element={<Verdict />} />
                  <Route path="/benchmark" element={<Benchmark />} />
                  <Route path="/compare" element={<Compare />} />
                  <Route path="/learn" element={<Learn />} />
                  <Route path="/learn/:protocol" element={<Learn />} />
                  <Route path="/docs" element={<Docs />} />
                  <Route path="/monitor/:token" element={<Monitor />} />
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
