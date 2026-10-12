/**
 * Geometry of the landing story: one sticky stage, eight chapters, and a
 * scroll position `c` that runs 0..7 (chapter k rests at c = k, then the
 * domain passport carries over to k + 1 between c = k + HOLD and c = k + 1).
 */

export const CHAPTERS = [
  "Arrival",
  "The question",
  "The answer",
  "The checks",
  "The score",
  "The fix",
  "The proof",
  "Your turn",
] as const;

export const N = CHAPTERS.length;
/** Fraction of each chapter's scroll spent resting before the hand-off starts. */
export const HOLD = 0.45;
/** Viewport-heights of scroll per chapter step. */
export const STEP_VH = 115;

export interface Pose {
  c: number;
  x: number; // % of stage width
  y: number; // % of stage height
  s: number; // scale
}

/** Split a keyframe list into the parallel arrays useTransform wants. */
export function track(kf: Pose[]) {
  for (let i = 1; i < kf.length; i++) if (kf[i].c < kf[i - 1].c) throw new Error(`keyframes out of order at ${i}`);
  return { c: kf.map((k) => k.c), x: kf.map((k) => `${k.x}%`), y: kf.map((k) => `${k.y}%`), s: kf.map((k) => k.s) };
}

/** Chapter the reader is in: the one whose rest point is nearest. */
export function chapterAt(c: number): number {
  return Math.max(0, Math.min(N - 1, Math.round(c)));
}

/** Document scroll position that puts chapter k at rest. */
export function scrollForChapter(k: number, containerTop: number, range: number): number {
  return containerTop + (Math.max(0, Math.min(N - 1, k)) / (N - 1)) * range;
}

/**
 * Opacity window for something that belongs to chapter k: in just before its
 * rest point, out during the hand-off. Neighbouring windows never overlap, so
 * two chapters' copy is never on screen at once. The first chapter starts visible and
 * the last one stays.
 */
export function chapterWindow(k: number, inW = 0.3, outAt = HOLD + 0.05, outW = 0.16): { input: number[]; output: number[] } {
  if (k === 0) return { input: [0, outAt, outAt + outW], output: [1, 1, 0] };
  if (k === N - 1) return { input: [k - inW, k - 0.04], output: [0, 1] };
  return { input: [k - inW, k - 0.04, k + outAt, k + outAt + outW], output: [0, 1, 1, 0] };
}

/** 0..1 progress of c through [a, b], clamped. */
export function span(c: number, a: number, b: number): number {
  return Math.max(0, Math.min(1, (c - a) / (b - a)));
}

export type Pt = [number, number];

/** Point at t on a cubic bezier (the domain line's flight to DNS and the trails share it). */
export function bezier(t: number, p0: Pt, p1: Pt, p2: Pt, p3: Pt): Pt {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}
