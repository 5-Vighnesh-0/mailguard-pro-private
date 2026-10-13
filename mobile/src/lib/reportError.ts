import Constants from "expo-constants";
import { Platform } from "react-native";
import { API_URL } from "./api";

/**
 * Crash reports to our API (/api/client-error), which forwards them to Sentry: no native
 * Sentry module, so it works in Expo Go too. At most MAX per launch; never throws.
 */
const MAX = 5;
let sent = 0;

export function reportError(error: unknown, extra?: string) {
  if (__DEV__ || !API_URL || sent >= MAX) return; // dev errors show in the red box already
  sent++;
  const e = error instanceof Error ? error : new Error(String(error));
  fetch(`${API_URL}/api/client-error`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "app",
      message: e.message.slice(0, 300),
      stack: `${e.stack ?? ""}${extra ? `\n${extra}` : ""}`.slice(0, 4000),
      release: Constants.expoConfig?.version ?? "",
      platform: `${Platform.OS} ${Platform.Version}`,
    }),
  }).catch(() => {});
}

type Handler = (error: Error, isFatal?: boolean) => void;
const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(h: Handler): void } };

/** Uncaught JS errors anywhere in the app; the default handler still runs afterwards. */
export function listenForErrors() {
  const eu = g.ErrorUtils;
  if (!eu) return;
  const previous = eu.getGlobalHandler();
  eu.setGlobalHandler((error, isFatal) => {
    reportError(error, isFatal ? "fatal" : undefined);
    previous(error, isFatal);
  });
}
