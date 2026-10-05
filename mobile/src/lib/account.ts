import AsyncStorage from "@react-native-async-storage/async-storage";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { useSyncExternalStore } from "react";
import { API_URL, api, ApiError, setOnUnauthorized, type Account } from "./api";
import { isWeb } from "./theme";

// The session token lives in the Keychain / Keystore; the web build has no secure store.
const KEY = "mailguard.session";
const USER_KEY = "mailguard.user"; // last known profile, so offline launches stay signed in
const store = {
  get: () => (isWeb ? AsyncStorage.getItem(KEY) : SecureStore.getItemAsync(KEY)),
  set: (v: string) => (isWeb ? AsyncStorage.setItem(KEY, v) : SecureStore.setItemAsync(KEY, v)),
  clear: () => (isWeb ? AsyncStorage.removeItem(KEY) : SecureStore.deleteItemAsync(KEY)),
};

type State = { ready: boolean; token: string | null; user: Account | null };
let state: State = { ready: false, token: null, user: null };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

const rememberUser = (user: Account) => AsyncStorage.setItem(USER_KEY, JSON.stringify(user)).catch(() => {});

/** Apply a fetched profile unless the user signed out or switched while it was in flight. */
function applyUser(token: string, user: Account) {
  if (state.token !== token) return;
  rememberUser(user);
  set({ ...state, user });
}

export const session = () => state;

export function useAccount() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

/** Restore the saved session at launch. Offline keeps it; only a rejected token signs out. */
export async function restoreSession() {
  const token = await store.get().catch(() => null);
  if (!token) return set({ ready: true, token: null, user: null });
  const cached = await AsyncStorage.getItem(USER_KEY).then((s) => (s ? (JSON.parse(s) as Account) : null)).catch(() => null);
  set({ ready: true, token, user: state.user ?? cached });
  try {
    const { user } = await api.me(token);
    rememberUser(user);
    set({ ready: true, token, user });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) await forget();
  }
}

async function start(token: string, user: Account) {
  await store.set(token);
  rememberUser(user);
  set({ ready: true, token, user });
  // Lazy import: recent.ts reads the session, so avoid a cycle at load time
  (await import("./recent")).syncRecent().catch(() => {});
}

export async function signIn(email: string, password: string) {
  const r = await api.signIn(email.trim(), password);
  await start(r.token, r.user);
}

export async function signUp(email: string, password: string) {
  const r = await api.signUp(email.trim(), password);
  await start(r.token, r.user);
}

export const requestReset = (email: string) => api.forgotPassword(email.trim());

export async function resetPassword(email: string, code: string, password: string) {
  const r = await api.resetPassword(email.trim(), code.trim(), password);
  await start(r.token, r.user);
}

export async function verifyEmail(code: string) {
  if (!state.token) return;
  const token = state.token;
  const { user } = await api.verifyEmail(token, code.trim());
  applyUser(token, user);
}

/** Re-read the account (name, stats, sign-in methods) when the account screen opens. */
export async function refreshUser() {
  if (!state.token) return;
  const token = state.token;
  const { user } = await api.me(token);
  applyUser(token, user);
}

export async function updateName(name: string) {
  if (!state.token) return;
  const token = state.token;
  const { user } = await api.updateProfile(token, name);
  applyUser(token, user);
}

/** Change, or set for Google/GitHub/Apple-only accounts; other devices are signed out. */
export async function changePassword(current: string, next: string) {
  if (!state.token) return;
  const token = state.token;
  const { user } = await api.changePassword(token, current, next);
  applyUser(token, user);
}

export const resendVerification = () => (state.token ? api.sendVerification(state.token) : Promise.resolve());

async function forget() {
  await store.clear().catch(() => {});
  // History is the signed-in user's; don't hand it to whoever signs in next
  await AsyncStorage.multiRemove(["mailguard.recent.v2", USER_KEY]).catch(() => {});
  set({ ready: true, token: null, user: null });
}
// Only the current token's rejection signs out; a stale request from an old session must not
setOnUnauthorized((authorization) => {
  if (authorization === `Bearer ${state.token}`) void forget();
});

export async function signOut() {
  const token = state.token;
  await forget();
  if (token) api.signOut(token).catch(() => {});
}

export async function deleteAccount() {
  if (state.token) await api.deleteAccount(state.token);
  await forget();
}

export type Provider = "apple" | "google" | "github";
export class SignInCancelled extends Error {}

/** Which sign-in options this server has set up (empty when it can't be reached). */
export const loadProviders = () => api.providers().then((r) => r.providers as Provider[]).catch(() => [] as Provider[]);

const b64url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Google / GitHub: the server runs the OAuth exchange (secrets stay
 * there) and hands back a one-time code, redeemable only with our PKCE verifier.
 */
export async function signInWith(provider: Exclude<Provider, "apple">) {
  const verifier = b64url(btoa(String.fromCharCode(...Crypto.getRandomBytes(48))));
  const challenge = b64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const redirect = Linking.createURL("auth");
  const url = `${API_URL}/api/auth/oauth/${provider}/start?${new URLSearchParams({ redirect, challenge })}`;
  const result = await WebBrowser.openAuthSessionAsync(url, redirect);
  if (result.type !== "success") throw new SignInCancelled();
  const { error, code } = Linking.parse(result.url).queryParams ?? {};
  if (typeof error === "string") throw new ApiError(error, 400);
  const r = await api.oauthFinish(typeof code === "string" ? code : "", verifier);
  await start(r.token, r.user);
}

export async function signInWithApple() {
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL] });
    if (!credential.identityToken) throw new ApiError("Apple didn't return a sign-in token. Please try again.", 400);
    const r = await api.apple(credential.identityToken);
    await start(r.token, r.user);
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") throw new SignInCancelled();
    throw e;
  }
}
