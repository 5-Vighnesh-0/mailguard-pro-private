import { motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import heroPhoto from "../assets/pages/monitor.webp";
import PageHero, { HERO_TITLE } from "../components/PageHero";
import { RiseText } from "../components/ui";
import { usePageTitle } from "../lib/usePageTitle";
import { magnetic } from "../lib/stringTune";

export default function NotFound() {
  usePageTitle("Page not found");
  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12">
      <PageHero photo={heroPhoto} position="80% 50%" eyebrow="NXDOMAIN · 404">
        {/* the error code, big and stamped like a failed checkpoint */}
        <motion.p
          aria-hidden
          className="display-wide mb-2 w-fit -rotate-3 rounded-xl border-[3px] border-fail-ink px-4 pt-1 font-display text-[clamp(4rem,3rem+5vw,8rem)] font-extrabold leading-[0.9] tracking-[-0.05em] text-fail-ink"
          initial={{ scale: 2.2, opacity: 0 }}
          animate={{ scale: [2.2, 0.94, 1.03, 1], opacity: 1 }}
          transition={{ duration: 0.7, times: [0, 0.55, 0.8, 1], delay: 0.25, opacity: { duration: 0.2, delay: 0.25 } }}
        >
          404
        </motion.p>
        <h1 className={HERO_TITLE}>
          <RiseText text="This page doesn't resolve" />
        </h1>
        <p className="mt-3 text-ink-muted">The link may be broken, or the page may have moved.</p>
        <Link to="/" {...magnetic} className="btn btn-primary btn-magnetic mt-8 h-11 px-5">
          <ArrowLeft className="h-4 w-4" /> Back to scanner
        </Link>
      </PageHero>
    </div>
  );
}
