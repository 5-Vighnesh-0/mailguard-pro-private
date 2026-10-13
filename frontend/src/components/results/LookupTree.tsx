import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ChevronRight, CornerDownRight } from "lucide-react";
import { useState } from "react";
import type { SpfTreeNode } from "../../lib/types";

const LIMIT = 10;

function costColor(cost: number) {
  if (cost >= 4) return { bar: "bg-fail-ink", text: "text-fail-ink" };
  if (cost >= 2) return { bar: "bg-warn", text: "text-warn" };
  return { bar: "bg-sky", text: "text-sky-soft" };
}

function Row({ node, depth }: { node: SpfTreeNode; depth: number }) {
  const [open, setOpen] = useState(depth < 1);
  const hasKids = node.children.length > 0 || node.terms.length > 0 || node.ips.length > 0;
  const c = costColor(node.cost);
  return (
    <li>
      <button
        type="button"
        onClick={() => hasKids && setOpen((v) => !v)}
        aria-expanded={hasKids ? open : undefined}
        className="group grid w-full grid-cols-[minmax(0,1fr)_120px_64px] items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/[0.03]"
        style={{ paddingLeft: 8 + depth * 20 }}
      >
        <span className="flex min-w-0 items-center gap-2">
          {hasKids ? (
            <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-ink-dim transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${open ? "rotate-90" : ""}`} />
          ) : (
            <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-ink-dim/60" />
          )}
          <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-dim">{node.via}</span>
          <span className="truncate font-mono text-[12.5px] text-white">{node.domain}</span>
          {node.ips.length > 0 && <span className="shrink-0 font-mono text-[11px] text-ink-dim">{node.ips.length} range{node.ips.length === 1 ? "" : "s"}</span>}
          {node.error && (
            <span className="flex shrink-0 items-center gap-1 text-[11px] text-fail-ink">
              <AlertTriangle className="h-3 w-3" /> {node.error}
            </span>
          )}
        </span>
        <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
          <motion.span className={`block h-full rounded-full ${c.bar}`} initial={{ width: "0%" }} animate={{ width: `${(node.cost / LIMIT) * 100}%` }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
        </span>
        <span className={`text-right font-mono text-[12px] ${c.text}`}>
          {node.cost} lookup{node.cost === 1 ? "" : "s"}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && hasKids && (
          <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
            {node.terms.map((t) => (
              <li key={t} className="grid grid-cols-[minmax(0,1fr)_120px_64px] items-center gap-3 px-2 py-1.5" style={{ paddingLeft: 8 + (depth + 1) * 20 }}>
                <span className="flex min-w-0 items-center gap-2 font-mono text-[12px] text-warn">
                  <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-ink-dim/60" />
                  <span className="truncate">{t}</span>
                </span>
                <span />
                <span className="text-right font-mono text-[12px] text-warn">1 lookup</span>
              </li>
            ))}
            {node.children.map((child, i) => (
              <Row key={`${child.domain}-${i}`} node={child} depth={depth + 1} />
            ))}
            {node.ips.length > 0 && (
              <li className="px-2 py-1.5 font-mono text-[11.5px] text-ink-dim" style={{ paddingLeft: 30 + (depth + 1) * 20 }}>
                {node.ips.slice(0, 6).join("  ")}
                {node.ips.length > 6 && ` … +${node.ips.length - 6} more`} <span className="text-ink-dim/70">(free: no lookups)</span>
              </li>
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </li>
  );
}

export default function LookupTree({ tree }: { tree: SpfTreeNode }) {
  const heaviest = [...tree.children].sort((a, b) => b.cost - a.cost)[0];
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/25 p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2">
        <span className="label-tech text-ink-dim">Include tree · where the lookup budget goes</span>
        {heaviest && heaviest.cost >= 2 && (
          <span className="text-[12px] text-ink-muted">
            Heaviest: <span className="font-mono text-warn">{heaviest.domain}</span> ({heaviest.cost} of {LIMIT})
          </span>
        )}
      </div>
      {/* rows keep a readable width and scroll sideways on phones instead of piling up */}
      <ul className="scrollbar-thin overflow-x-auto [&>li]:min-w-[440px]">
        {tree.terms.map((t) => (
          <li key={t} className="flex items-center justify-between px-2 py-1.5 font-mono text-[12px] text-warn">
            <span>{t}</span>
            <span>1 lookup</span>
          </li>
        ))}
        {tree.children.map((child, i) => (
          <Row key={`${child.domain}-${i}`} node={child} depth={0} />
        ))}
      </ul>
    </div>
  );
}
