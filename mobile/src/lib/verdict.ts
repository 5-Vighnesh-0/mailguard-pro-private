import { router } from "expo-router";
import type { EmailVerdict } from "./types";

// The verdict is too big for route params, so it's handed to the screen in memory (as the website
// passes it in router state). shortcut: lost if the app reloads on that screen; the screen then
// asks you to analyze again. Persist it if deep links to a verdict are ever needed.
let last: EmailVerdict | null = null;

export const lastVerdict = () => last;

export function openVerdict(v: EmailVerdict) {
  last = v;
  router.push("/verdict");
}
