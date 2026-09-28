import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import type { ScanReport } from "./types";

// Reports survive client-side navigation (Compare → Results → back) without
// re-fetching. The server also caches for 5 minutes.
const memory = new Map<string, ScanReport>();
const inflight = new Map<string, Promise<ScanReport>>();

const keyOf = (domain: string, selectors: string[]) => `${domain}|${[...selectors].sort().join(",")}`;

export function fetchScan(domain: string, fresh = false, selectors: string[] = []): Promise<ScanReport> {
  const key = keyOf(domain, selectors);
  if (!fresh) {
    const hit = memory.get(key);
    if (hit) return Promise.resolve(hit);
    const pending = inflight.get(key);
    if (pending) return pending;
  }
  const p = api
    .scan(domain, fresh, selectors)
    .then((r) => {
      memory.set(key, r);
      return r;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function peekScan(domain: string, selectors: string[] = []): ScanReport | undefined {
  return memory.get(keyOf(domain, selectors));
}

interface State {
  data: ScanReport | null;
  error: ApiError | null;
  loading: boolean;
}

export function useScan(domain: string | null, selectors: string[] = []) {
  const selKey = selectors.join(",");
  const [state, setState] = useState<State>(() => ({
    data: domain ? peekScan(domain, selectors) ?? null : null,
    error: null,
    loading: !!domain && !peekScan(domain, selectors),
  }));
  const seq = useRef(0);

  const run = useCallback(
    (fresh: boolean) => {
      if (!domain) return;
      const id = ++seq.current;
      const sels = selKey ? selKey.split(",") : [];
      // While a rescan / custom-selector scan runs, keep showing the previous
      // report, but only if it's for this same domain
      const same = (s: State) => (s.data?.domain === domain ? s.data : null);
      setState((s) => ({ data: peekScan(domain, sels) ?? same(s), error: null, loading: true }));
      fetchScan(domain, fresh, sels)
        .then((data) => id === seq.current && setState({ data, error: null, loading: false }))
        .catch((e: unknown) => {
          if (id !== seq.current) return;
          const err = e instanceof ApiError ? e : new ApiError(String(e), 0);
          setState((s) => ({ data: s.data?.domain === domain ? s.data : null, error: err, loading: false }));
        });
    },
    [domain, selKey],
  );

  useEffect(() => {
    run(false);
  }, [run]);

  return { ...state, rescan: () => run(true) };
}
