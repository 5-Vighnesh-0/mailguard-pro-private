import { useState } from "react";

const KEY = "mg-results-order";

/** Keep only known ids, once each, and append any the saved order is missing (new sections). */
export function sanitizeOrder(raw: unknown, defaults: readonly string[]): string[] {
  const saved = Array.isArray(raw) ? raw.filter((x, i, a): x is string => defaults.includes(x) && a.indexOf(x) === i) : [];
  return [...saved, ...defaults.filter((d) => !saved.includes(d))];
}

/** The Results section order, remembered per browser. */
export function useSectionOrder(defaults: readonly string[]) {
  const [order, setOrder] = useState<string[]>(() => {
    try {
      return sanitizeOrder(JSON.parse(localStorage.getItem(KEY) ?? "null"), defaults);
    } catch {
      return [...defaults];
    }
  });
  const save = (next: string[]) => {
    setOrder(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage blocked: order lasts for this visit */
    }
  };
  const move = (id: string, by: number) => {
    const i = order.indexOf(id);
    const j = Math.max(0, Math.min(order.length - 1, i + by));
    if (i === j) return;
    const next = [...order];
    next.splice(j, 0, next.splice(i, 1)[0]);
    save(next);
  };
  const reset = () => {
    setOrder([...defaults]);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* storage blocked */
    }
  };
  return { order, setOrder: save, move, reset, customised: order.join() !== defaults.join() };
}
