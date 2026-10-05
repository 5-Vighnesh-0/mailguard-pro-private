import { motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { LogoMark } from "../components/Logo";
import { RiseText } from "../components/ui";
import { usePageTitle } from "../lib/usePageTitle";
import { magnetic } from "../lib/stringTune";

export default function NotFound() {
  usePageTitle("Page not found");
  return (
    <div className="grid min-h-[65vh] place-items-center px-4 text-center">
      <div>
        <motion.div className="mx-auto w-fit animate-float" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <LogoMark size={88} />
        </motion.div>
        <p className="mt-8 font-mono text-sm text-pink-soft">NXDOMAIN · 404</p>
        <h1 className="split-rise mt-2 font-display text-4xl font-bold text-white">
          <RiseText text="This page doesn't resolve" />
        </h1>
        <p className="mt-3 text-ink-muted">The link may be broken, or the page may have moved.</p>
        <Link to="/" {...magnetic} className="btn btn-primary btn-magnetic mt-8 h-11 px-5">
          <ArrowLeft className="h-4 w-4" /> Back to scanner
        </Link>
      </div>
    </div>
  );
}
