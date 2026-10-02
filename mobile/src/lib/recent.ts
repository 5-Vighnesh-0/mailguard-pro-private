import AsyncStorage from "@react-native-async-storage/async-storage";
import { session } from "./account";
import { api } from "./api";

const KEY = "mailguard.recent.v2";
const MAX = 20;

export interface RecentScan {
  domain: string;
  grade: string;
  score: number;
  at: number;
}

export async function loadRecent(): Promise<RecentScan[]> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
    return Array.isArray(list) ? list.filter((r) => typeof r?.domain === "string") : [];
  } catch {
    return [];
  }
}

export async function pushRecent(scan: RecentScan): Promise<void> {
  const list = [scan, ...(await loadRecent()).filter((r) => r.domain !== scan.domain)].slice(0, MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
  const { token } = session();
  if (token) api.saveScan(token, { domain: scan.domain, score: scan.score, grade: scan.grade, scanned_at: scan.at }).catch(() => {});
}

export async function removeRecent(domain: string): Promise<RecentScan[]> {
  const list = (await loadRecent()).filter((r) => r.domain !== domain);
  await AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
  const { token } = session();
  if (token) api.forgetScan(token, domain).catch(() => {});
  return list;
}

/**
 * Signed in: upload this device's scans, then take the account's list (newest
 * scan per domain) as the local one. Returns the merged list.
 */
export async function syncRecent(): Promise<RecentScan[]> {
  const { token } = session();
  const local = await loadRecent();
  if (!token) return local;
  await Promise.all(local.map((r) => api.saveScan(token, { domain: r.domain, score: r.score, grade: r.grade, scanned_at: r.at }).catch(() => {})));
  const { scans } = await api.savedScans(token);
  const byDomain = new Map<string, RecentScan>();
  for (const r of [...scans.map((x) => ({ domain: x.domain, grade: x.grade, score: x.score, at: x.scanned_at })), ...local]) {
    const seen = byDomain.get(r.domain);
    if (!seen || r.at > seen.at) byDomain.set(r.domain, r);
  }
  const list = [...byDomain.values()].sort((a, b) => b.at - a.at).slice(0, MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
  return list;
}
