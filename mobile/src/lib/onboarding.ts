import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

// First-launch walkthrough: shown once, replayable from the Scan screen's help button.
const KEY = "mailguard.walkthrough.v1";

/** null while the stored flag loads; true while the walkthrough is on screen. */
let showing: boolean | null = null;
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  showing = v;
  listeners.forEach((l) => l());
};

export async function loadWalkthrough() {
  const seen = await AsyncStorage.getItem(KEY).catch(() => "1"); // storage failing never traps anyone in it
  set(!seen);
}

export const showWalkthrough = () => set(true);

export function finishWalkthrough() {
  set(false);
  AsyncStorage.setItem(KEY, "1").catch(() => {});
}

export function useWalkthrough() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => showing,
  );
}
