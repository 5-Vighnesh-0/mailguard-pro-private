# Code-review "should fix" items — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the remaining "should fix" findings from the 2026-10-05 whole-project review across the website, mobile app and API, with the smallest working change each.

**Architecture:** Three independent tracks that touch disjoint files, so they can run in parallel: Website (`frontend/`), Mobile (`mobile/`), API (`app.py` + `tests/`). Tasks inside a track run in order.

**Tech Stack:** React 19 + Vite + Playwright (website), Expo 57 / React Native 0.86 (mobile), Flask + pytest (API).

## Global Constraints

- **Do NOT commit, stage, stash, or change branches.** The user wants every change left in the working tree so it can be discarded. Ignore the "Commit" convention from the plan template; there are no commit steps.
- Ponytail: shortest working diff. No new dependencies. No refactors beyond the task.
- Match surrounding code style and comment density.
- Out of scope (need a user decision): OAuth `exp://` / `host.exp.Exponent` in `render.yaml`, mobile login walls (App Store 5.1.1), Alembic migrations, splitting `Results.tsx`.
- Website checks: `cd frontend && npx tsc -p tsconfig.json --noEmit && npx vitest run && npx vite build && npx playwright test` (16 e2e tests pass today).
- Mobile checks (no test runner exists; do not add one): `cd mobile && npx tsc --noEmit && npx expo lint`.
- API checks: `venv/bin/python -m pytest -q && venv/bin/ruff check .` (185 pass today).

---

## Track W — Website

### Task W1: Reject non-JSON success responses; unknown verdicts fall back

**Files:**
- Modify: `frontend/src/lib/api.ts` (inside `request`, after the `!res.ok` block)
- Modify: `frontend/src/pages/Verdict.tsx` (`const meta = VERDICTS[v.verdict];`)
- Test: `frontend/e2e/site.spec.ts`

**Interfaces:** Produces nothing new; `request<T>` now throws `ApiError` when a 2xx body isn't a JSON object.

- [ ] **Step 1: Write the failing test** (append to `frontend/e2e/site.spec.ts`)

```ts
test("a non-JSON answer from the API shows an error, not a crash", async ({ page }) => {
  await page.route("**/api/scan", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html>proxy page</html>" }));
  await page.goto("/results/stripe.com");
  await expect(page.getByText("Scan failed")).toBeVisible();
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd frontend && npx vite build && npx playwright test -g "non-JSON" --project=desktop`
Expected: FAIL (the page crashes into the error boundary, "Scan failed" never shows).

- [ ] **Step 3: Minimal implementation**

In `frontend/src/lib/api.ts`, directly after the `if (!res.ok) { ... }` block and before `return body as T;`:

```ts
  if (body === null || typeof body !== "object") {
    throw new ApiError("The server sent an unexpected response. Please try again.", res.status);
  }
```

In `frontend/src/pages/Verdict.tsx` replace `const meta = VERDICTS[v.verdict];` with:

```ts
  const meta = VERDICTS[v.verdict] ?? VERDICTS.CAUTION; // a verdict the backend adds later
```

- [ ] **Step 4: Run all website checks** (see Global Constraints). Expected: all pass, 17 e2e tests.

### Task W2: Reveal stops animating `filter` (it disables glass blur inside)

**Files:**
- Modify: `frontend/src/components/ui.tsx` (`Reveal`, the `initial` / `whileInView` / `transition` props)

- [ ] **Step 1: Implementation** — in `Reveal`, change

```tsx
      initial={reduce ? false : { opacity: 0, filter: "blur(8px)", ...offset }}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
```

to

```tsx
      // No filter: a filter on an ancestor turns off its glass cards' backdrop blur
      initial={reduce ? false : { opacity: 0, ...offset }}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1 }}
```

and delete the `filter: { duration: 0.6, delay, ease: EASE },` line from `transition`.

- [ ] **Step 2: Verify** — `grep -n 'blur(8px)' frontend/src/components/ui.tsx` prints nothing; run all website checks; all pass.

### Task W3: Results resets per-domain UI state when the domain changes

**Files:**
- Modify: `frontend/src/pages/Results.tsx` (the final `return (` of the `Results` component, the outer `<div className="mx-auto max-w-[1440px] ...">`)

- [ ] **Step 1: Implementation** — add `key={data.domain}` to that outer div:

```tsx
    <div key={data.domain} className="mx-auto max-w-[1440px] min-[1920px]:max-w-[1680px] px-4 pt-8 sm:px-6 lg:px-12">
```

Why: the route shares one `Results` instance across domains, so `SelectorForm` input and Inspection/Fixes toggles kept the previous domain's values (domain B could be scanned with domain A's DKIM selectors).

- [ ] **Step 2: Verify** — run all website checks; all pass.

---

## Track M — Mobile

### Task M1: Signing out or deleting the account clears local history

**Files:**
- Modify: `mobile/src/lib/account.ts` (`forget()`)

Why: `mailguard.recent.v2` survived sign-out, and the next account to sign in uploaded it via `syncRecent()`.

- [ ] **Step 1: Implementation** — replace `forget()` with:

```ts
async function forget() {
  await store.clear().catch(() => {});
  // History is the signed-in user's; don't hand it to whoever signs in next
  await AsyncStorage.multiRemove(["mailguard.recent.v2", USER_KEY]).catch(() => {});
  set({ ready: true, token: null, user: null });
}
```

(`USER_KEY` is added in Task M3; if M1 runs first, add `const USER_KEY = "mailguard.user";` under `const KEY = "mailguard.session";` now and M3 reuses it.)

- [ ] **Step 2: Verify** — mobile checks pass.

### Task M2: A revoked token (401) signs the app out

**Files:**
- Modify: `mobile/src/lib/api.ts` (`request`)
- Modify: `mobile/src/lib/account.ts` (export a hook-up)

- [ ] **Step 1: Implementation** — in `mobile/src/lib/api.ts`, above `async function request`, add:

```ts
// account.ts registers this so a 401 on a signed-in call signs the app out
let onUnauthorized: (() => void) | null = null;
export const setOnUnauthorized = (fn: () => void) => (onUnauthorized = fn);
```

and replace `if (!res.ok) throw new ApiError(...)` with:

```ts
  if (res.status === 401 && new Headers(init.headers).has("Authorization")) onUnauthorized?.();
  if (!res.ok) throw new ApiError(body?.error ?? `Request failed (${res.status}).`, res.status);
```

In `mobile/src/lib/account.ts`, change the import to `import { API_URL, api, ApiError, setOnUnauthorized, type Account } from "./api";` and after the `forget()` function add:

```ts
setOnUnauthorized(() => void forget());
```

- [ ] **Step 2: Verify** — mobile checks pass.

### Task M3: Offline cold start keeps the signed-in user

**Files:**
- Modify: `mobile/src/lib/account.ts` (`restoreSession`, `start`, plus every place that `set`s a new `user`)

Why: only the token was saved, so offline the app showed sign-in forms and `claimScan` treated the user as anonymous.

- [ ] **Step 1: Implementation**
  - Under `const KEY = "mailguard.session";` add (skip if M1 already added it): `const USER_KEY = "mailguard.user"; // last known profile, so offline launches stay signed in`
  - Add a helper below `set`:

```ts
const rememberUser = (user: Account) => AsyncStorage.setItem(USER_KEY, JSON.stringify(user)).catch(() => {});
```

  - In `restoreSession`, replace `set({ ready: true, token, user: state.user });` with:

```ts
  const cached = await AsyncStorage.getItem(USER_KEY).then((s) => (s ? (JSON.parse(s) as Account) : null)).catch(() => null);
  set({ ready: true, token, user: state.user ?? cached });
```

    and after `const { user } = await api.me(token);` add `rememberUser(user);`.
  - In `start(token, user)`, after `await store.set(token);` add `rememberUser(user);`.
  - Anywhere else in the file that calls `set({ ... user ... })` with a fresh user from the server (e.g. `verifyEmail`, profile refresh), add `rememberUser(user);` next to it. Find them with `grep -n "set({ ready: true, token" mobile/src/lib/account.ts`.

- [ ] **Step 2: Verify** — mobile checks pass.

### Task M4: Free-scan slots are only used by valid, successful scans

**Files:**
- Modify: `mobile/src/lib/gate.ts` (`claimScan`)
- Modify: `mobile/src/app/(tabs)/(analyze,history,compare,message,learn)/results/[domain].tsx` (the `load` callback and the claim effect)

- [ ] **Step 1: Implementation** — in `gate.ts`, give `claimScan` a check-only mode:

```ts
/** True if this scan may run. Pass record=false to check without using a slot; record after the scan succeeds. */
export async function claimScan(domain: string, record = true): Promise<boolean> {
  if (session().user) return true;
  const d = domain.toLowerCase();
  const used = await freeUsed();
  if (used.includes(d)) return true;
  if (used.length >= FREE_SCANS) return false;
  if (record) await AsyncStorage.setItem(KEY, JSON.stringify([...used, d])).catch(() => {});
  return true;
}
```

  In the results screen:
  - import `cleanDomain` from `../../../../lib/api` (match the existing relative import path of `api` in that file).
  - In the claim `useEffect`, before `claimScan`, add:

```ts
    if (!cleanDomain(domain)) {
      setError("That doesn't look like a domain. Try something like example.com.");
      return;
    }
```

    and change `claimScan(domain)` to `claimScan(domain, false)`.
  - In `load`'s success handler, after `setReport(r);` add `claimScan(r.domain);` (records the slot now that the scan worked).

- [ ] **Step 2: Verify** — mobile checks pass.

### Task M5: Non-object responses throw; a crash shows a screen, not a blank app

**Files:**
- Modify: `mobile/src/lib/api.ts` (`request`, after the `!res.ok` line)
- Modify: `mobile/src/app/_layout.tsx` (export `ErrorBoundary`)

- [ ] **Step 1: Implementation** — in `request`, before `return body as T;`:

```ts
  if (body === null || typeof body !== "object") throw new ApiError("The server sent an unexpected response. Please try again.", res.status);
```

  In `mobile/src/app/_layout.tsx` add (expo-router renders it when a route throws):

```ts
export { ErrorBoundary } from "expo-router";
```

- [ ] **Step 2: Verify** — mobile checks pass.

---

## Track A — API

### Task A1: A cold benchmark cache never blocks a request for ~80s

**Files:**
- Modify: `app.py` (`api_benchmark`)
- Test: `tests/test_api.py` (append)

**Interfaces:** `/api/benchmark` returns the cached data (200), or the last good copy while refreshing, or `503 {"error": ...}` with `Retry-After: 60` while the first build runs. The website already shows "Benchmark unavailable" with a Retry button on errors.

- [ ] **Step 1: Write the failing test** (append to `tests/test_api.py`; reuse that file's existing Flask test-client fixture name — check the top of the file)

```python
def test_cold_benchmark_does_not_block(client, monkeypatch):
    import threading
    import time

    import app as app_module

    gate = threading.Event()

    def slow_build():
        gate.wait(5)
        return {"generated_at": 1, "elapsed_seconds": 0, "domains": []}

    monkeypatch.setattr(app_module, "_run_benchmark", slow_build)
    app_module.benchmark_cache.clear()
    t = time.monotonic()
    r = client.get("/api/benchmark")
    assert time.monotonic() - t < 1 and r.status_code == 503 and r.headers["Retry-After"] == "60"
    gate.set()
    for _ in range(50):
        r = client.get("/api/benchmark")
        if r.status_code == 200:
            break
        time.sleep(0.05)
    assert r.status_code == 200 and r.get_json()["domains"] == []
```

(If `SharedCache` has no `clear()`, use `app_module.benchmark_cache.delete("latest")` or whatever its API provides; check `email_checker/cache.py`.)

- [ ] **Step 2: Run it and watch it fail**

Run: `venv/bin/python -m pytest -q tests/test_api.py::test_cold_benchmark_does_not_block`
Expected: FAIL (the request blocks ~5s and returns 200).

- [ ] **Step 3: Minimal implementation** — replace `api_benchmark` with:

```python
_last_benchmark = None  # last good copy, served while a refresh runs


def _build_benchmark():
    global _last_benchmark
    try:
        data = _run_benchmark()
        benchmark_cache.set("latest", data)
        _last_benchmark = data
    finally:
        _benchmark_lock.release()


@app.route("/api/benchmark")
@limiter.limit("30 per minute")
def api_benchmark():
    """Live benchmark of well-known domains (cached for 6 hours, rebuilt in the background)."""
    data = benchmark_cache.get("latest")
    if data is not None:
        return jsonify(data)
    # One background build at a time; requests never wait the ~80s it takes
    if _benchmark_lock.acquire(blocking=False):
        threading.Thread(target=_build_benchmark, daemon=True).start()
    if _last_benchmark is not None:
        return jsonify(_last_benchmark)
    resp = _json_error("The benchmark is being built. Try again in a minute.", 503)
    resp.headers["Retry-After"] = "60"
    return resp
```

Check `_json_error` returns a Response (it is used as `return _json_error(...)` elsewhere; if it returns a `(response, status)` tuple, set the header on the response part). Make sure `threading` is imported in `app.py` (it is used by `_benchmark_lock`).

- [ ] **Step 4: Run API checks** (see Global Constraints). Expected: 186 passed, ruff clean.

---

## Self-review notes

- Coverage: every "should fix" item from the review is a task here except the ones listed as out of scope in Global Constraints.
- Names used across tasks: `USER_KEY` (M1, M3), `setOnUnauthorized` (M2), `claimScan(domain, record?)` (M4) — consistent.
