import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A fake Cloudflare widget: render() records its options, the test plays Cloudflare's callbacks.
type Opts = { callback: (t: string) => void; "error-callback": () => boolean; "expired-callback": () => void };
let opts: Opts;
const resets: string[] = [];

function fakeDom() {
  const el = () => ({ id: "", className: "", remove() {}, appendChild() {} }) as unknown as HTMLElement;
  const turnstile = {
    render: (_host: HTMLElement, o: Opts) => ((opts = o), "w1"),
    reset: (id: string) => void resets.push(id),
    remove: () => {},
  };
  vi.stubGlobal("window", { turnstile: undefined as unknown });
  vi.stubGlobal("document", {
    createElement: el,
    getElementById: () => null,
    body: { appendChild() {} },
    head: {
      appendChild(s: { onload: () => void }) {
        (window as unknown as { turnstile: unknown }).turnstile = turnstile;
        s.onload();
      },
    },
  });
}

async function load() {
  vi.resetModules();
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000BB");
  return import("./turnstile");
}

beforeEach(() => {
  fakeDom();
  resets.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("turnstileToken", () => {
  it("is off without a site key", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    const t = await import("./turnstile");
    expect(t.TURNSTILE_ON).toBe(false);
    expect(await t.turnstileToken()).toBeUndefined();
  });

  it("gives each concurrent request its own single-use token", async () => {
    vi.useFakeTimers();
    const t = await load();
    const a = t.turnstileToken();
    const b = t.turnstileToken();
    await vi.waitFor(() => expect(opts).toBeDefined());
    opts.callback("tok-1");
    await vi.advanceTimersByTimeAsync(1); // the widget is reset for the next token
    opts.callback("tok-2");
    expect(await a).toBe("tok-1");
    expect(await b).toBe("tok-2");
    expect(resets.length).toBeGreaterThan(0);
    vi.useRealTimers();
  });

  it("spends a warmed-up token at once, even after its slot unmounted", async () => {
    const t = await load();
    t.setTurnstileSlot({} as HTMLElement);
    await vi.waitFor(() => expect(opts).toBeDefined());
    opts.callback("warm");
    t.setTurnstileSlot(null);
    expect(await t.turnstileToken()).toBe("warm");
  });

  it("drops an expired token and rejects waiters when the check errors", async () => {
    const t = await load();
    t.setTurnstileSlot({} as HTMLElement);
    await vi.waitFor(() => expect(opts).toBeDefined());
    opts.callback("old");
    opts["expired-callback"]();
    const p = t.turnstileToken();
    await new Promise((r) => setTimeout(r, 0)); // it is now waiting for a token
    expect(opts["error-callback"]()).toBe(true);
    await expect(p).rejects.toThrow(t.TURNSTILE_FAILED);
  });
});
