import AsyncStorage from "@react-native-async-storage/async-storage";
import { session } from "./account";

// Signed out, the app scans this many different domains; rescans of those are free.
// ponytail: device-side only (the website shares the API anonymously); a reinstall resets it
export const FREE_SCANS = 5;
const KEY = "mailguard.free.v1";

export async function freeUsed(): Promise<string[]> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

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
