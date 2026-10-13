import { motion, useTransform, type MotionValue } from "motion/react";
import { Globe, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

/** One page of the booklet, in px. The open passport is 2P wide, H tall, spine at x = P. */
export const P = 230;
export const H = 320;

const PAPER = "linear-gradient(160deg, #f6f2e8 0%, #ece6d6 100%)";
// Faint guilloche so the paper reads as a security document, not a card
const GUILLOCHE = "repeating-radial-gradient(circle at 70% 30%, rgb(123 92 255 / 0.07) 0 1px, transparent 1px 7px)";
const INK = "#1f1b2e";
const INK_SOFT = "#4c4660";

export const slotTop = (i: number) => 52 + i * 64;
export const SLOT_X = P + 14;
export const SLOT_W = P - 28;
/** Where the "billing@" line sits on the identity page (left half). */
export const CLAIM: [number, number] = [P / 2, 171];

function mrz(domain: string) {
  return `P<MG<<${domain.toUpperCase().replace(/\./g, "<")}`.padEnd(30, "<").slice(0, 30);
}

/**
 * The domain passport: a CSS 3D booklet. The cover is a plane hinged at the
 * spine (front: the cover, back: the identity page); the page block under it
 * holds the visa slots. `open` runs 0 (closed) .. 1 (cover flat on the left).
 * `children` paint above both, in booklet coordinates.
 */
export default function Passport({
  domain,
  open,
  claimDim,
  coverStamp,
  stampText,
  children,
}: {
  domain: string;
  open: MotionValue<number>;
  claimDim: MotionValue<number>;
  coverStamp: MotionValue<number>;
  stampText: string;
  children?: ReactNode;
}) {
  const rotateY = useTransform(open, [0, 1], [0, -180]);
  // Safari ignores backface-visibility on faces whose children get their own compositing
  // layers (the animated claim line and stamp), so the identity page showed through the
  // closed cover, mirrored. Hiding whichever face has turned away works in every engine.
  const frontVis = useTransform(open, (v) => (v < 0.5 ? "visible" : "hidden"));
  const backVis = useTransform(open, (v) => (v < 0.5 ? "hidden" : "visible"));
  // Closed, the cover is centred on the anchor; open, the spine is.
  const shift = useTransform(open, [0, 1], [-P / 2, 0]);
  const claimO = useTransform(claimDim, [0, 1], [1, 0.25]);
  // The closing stamp slams down onto the cover rather than fading in
  const stampScale = useTransform(coverStamp, [0, 0.65, 0.85, 1], [2.6, 0.92, 1.04, 1]);
  const stampO = useTransform(coverStamp, [0, 0.3], [0, 1]);

  return (
    <motion.div className="relative" style={{ width: 2 * P, height: H, x: shift }}>
      <div className="absolute inset-0" style={{ perspective: 1800 }}>
        <div className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
          {/* page block: a few page edges peek out under the right page */}
          <div className="absolute top-0 rounded-r-[14px]" style={{ left: P, width: P, height: H, background: "#d9d2bf", transform: "translate(5px, 5px)", boxShadow: "0 40px 70px -24px rgb(5 4 20 / 0.9)" }} />
          <div className="absolute top-0 rounded-r-[14px]" style={{ left: P, width: P, height: H, background: "#e4dece", transform: "translate(2.5px, 2.5px)" }} />
          <div className="absolute top-0 overflow-hidden rounded-r-[14px]" style={{ left: P, width: P, height: H, background: `${GUILLOCHE}, ${PAPER}`, color: INK }}>
            <div className="absolute inset-y-0 left-0 w-6" style={{ background: "linear-gradient(90deg, rgb(31 27 46 / 0.18), transparent)" }} />
            <p className="absolute left-[14px] top-[18px] font-mono text-[9px] font-semibold uppercase tracking-[0.16em]" style={{ color: INK_SOFT }}>Visas · page 2</p>
            <p className="absolute right-[14px] top-[18px] font-mono text-[9px]" style={{ color: INK_SOFT }}>{domain}</p>
            {["SPF", "DKIM", "DMARC", "MX"].map((name, i) => (
              <div key={name} className="absolute rounded-md border border-dashed" style={{ left: 14, top: slotTop(i), width: SLOT_W, height: 56, borderColor: "rgb(76 70 96 / 0.35)" }}>
                <span className="absolute left-2 top-1.5 font-mono text-[9px] font-semibold tracking-[0.12em]" style={{ color: INK_SOFT }}>{name}</span>
                <span className="absolute bottom-1.5 left-2 font-mono text-[8.5px]" style={{ color: "rgb(76 70 96 / 0.7)" }}>awaiting DNS</span>
              </div>
            ))}
            <p className="absolute bottom-3 left-[14px] font-mono text-[8px] tracking-[0.2em]" style={{ color: "rgb(76 70 96 / 0.6)" }}>{mrz(domain)}</p>
          </div>

          {/* the cover: hinged at the spine */}
          <motion.div className="absolute top-0" style={{ left: P, width: P, height: H, transformOrigin: "0% 50%", transformStyle: "preserve-3d", rotateY }}>
            {/* front */}
            <motion.div
              className="absolute inset-0 overflow-hidden rounded-r-[14px] rounded-l-[4px]"
              style={{
                visibility: frontVis,
                backfaceVisibility: "hidden",
                WebkitBackfaceVisibility: "hidden",
                background: "radial-gradient(120% 80% at 30% 10%, #3a3290 0%, #221d5c 45%, #14113a 100%)",
                boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.12), inset 0 0 0 1px rgb(205 191 255 / 0.12), 0 30px 60px -20px rgb(5 4 20 / 0.9)",
              }}
            >
              <div className="absolute inset-y-0 left-0 w-3" style={{ background: "linear-gradient(90deg, rgb(0 0 0 / 0.35), transparent)" }} />
              <div className="absolute inset-x-0 top-[38%] h-px" style={{ background: "linear-gradient(90deg, transparent, rgb(205 191 255 / 0.55), transparent)" }} />
              <p className="absolute inset-x-0 top-7 text-center font-mono text-[10px] font-semibold uppercase tracking-[0.32em] text-violet-soft">Domain passport</p>
              <div className="absolute left-1/2 top-[30%] grid h-16 w-16 -translate-x-1/2 place-items-center rounded-full border border-violet-soft/40" style={{ background: "radial-gradient(circle, rgb(205 191 255 / 0.18), transparent 70%)" }}>
                <ShieldCheck className="h-8 w-8 text-violet-soft" strokeWidth={1.5} />
              </div>
              <p className="absolute inset-x-3 top-[58%] text-center font-display text-[22px] font-semibold leading-tight tracking-tight text-white">{domain}</p>
              <p className="absolute inset-x-0 top-[70%] text-center font-mono text-[9px] uppercase tracking-[0.22em] text-violet-soft/80">Issued from public DNS</p>
              <motion.p
                className="absolute bottom-7 left-1/2 -translate-x-1/2 -rotate-6 whitespace-nowrap rounded-md border-2 border-signal px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-signal"
                style={{ opacity: stampO, scale: stampScale }}
              >
                {stampText}
              </motion.p>
            </motion.div>
            {/* back: the identity page */}
            <motion.div
              className="absolute inset-0 overflow-hidden rounded-l-[14px]"
              style={{ visibility: backVis, backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", transform: "rotateY(180deg)", background: `${GUILLOCHE}, ${PAPER}`, color: INK }}
            >
              <div className="absolute inset-y-0 right-0 w-6" style={{ background: "linear-gradient(270deg, rgb(31 27 46 / 0.18), transparent)" }} />
              <p className="absolute left-[14px] top-[18px] font-mono text-[9px] font-semibold uppercase tracking-[0.16em]" style={{ color: INK_SOFT }}>Identity · page 1</p>
              <div className="absolute left-[14px] top-[44px] grid h-[84px] w-[68px] place-items-center rounded-md" style={{ background: "rgb(123 92 255 / 0.12)", border: "1px solid rgb(76 70 96 / 0.25)" }}>
                <Globe className="h-8 w-8" style={{ color: "#4b3fd0" }} strokeWidth={1.4} />
              </div>
              <dl className="absolute left-[96px] right-[14px] top-[44px] space-y-2 font-mono text-[9px] leading-tight">
                <div><dt style={{ color: INK_SOFT }}>DOMAIN</dt><dd className="text-[11px] font-semibold">{domain}</dd></div>
                <div><dt style={{ color: INK_SOFT }}>ISSUER</dt><dd>Public DNS</dd></div>
                <div><dt style={{ color: INK_SOFT }}>PROOF</dt><dd>SPF · DKIM · DMARC</dd></div>
              </dl>
              <p className="absolute left-[14px] top-[146px] font-mono text-[9px]" style={{ color: INK_SOFT }}>CLAIMS TO HAVE SENT</p>
              <motion.p className="absolute left-[14px] right-[14px] top-[160px] truncate rounded border px-2 py-1 font-mono text-[11px] font-semibold" style={{ opacity: claimO, borderColor: "rgb(76 70 96 / 0.3)" }}>
                billing@{domain}
              </motion.p>
              <p className="absolute bottom-7 left-[14px] font-mono text-[8px] tracking-[0.2em]" style={{ color: "rgb(76 70 96 / 0.6)" }}>{mrz(domain)}</p>
              <p className="absolute bottom-3 left-[14px] font-mono text-[8px] tracking-[0.2em]" style={{ color: "rgb(76 70 96 / 0.6)" }}>{"MG7489<<RFC<<<<<<<<<<<<<<<<<<"}</p>
            </motion.div>
          </motion.div>
        </div>
      </div>
      {/* overlay: everything that travels on top of the pages */}
      <div className="absolute inset-0">{children}</div>
    </motion.div>
  );
}
