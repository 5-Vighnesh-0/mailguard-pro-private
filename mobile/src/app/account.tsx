import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Easing, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { BeamCard } from "../components/BeamCard";
import { CodeInput } from "../components/CodeInput";
import { GitHubMark, GoogleMark } from "../components/BrandIcons";
import { Icon } from "../components/Icon";
import { PrimaryButton, Tap } from "../components/ui";
import { deleteAccount, loadProviders, requestReset, resendVerification, resetPassword, verifyEmail, signIn, SignInCancelled, signInWith, signInWithApple, signOut, signUp, useAccount, type Provider } from "../lib/account";
import { ApiError } from "../lib/api";
import { color, font, gradient, isWeb, radius, type } from "../lib/theme";

const SHIELD = require("../../assets/plates/hero-shield.png");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AccountScreen() {
  const { user } = useAccount();
  return (
    <View style={s.screen}>
      <View pointerEvents="none" style={[s.glow, gradient("radial-gradient(circle 200px at 50% 30%, rgba(47,107,255,0.30) 0%, rgba(47,107,255,0.08) 55%, rgba(47,107,255,0) 100%)")]} />
      <Tap onPress={() => router.back()} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
        <Icon ios="xmark" material="close" size={15} color="#fff" />
      </Tap>
      {user ? <SignedIn email={user.email} verified={!!user.verified} /> : <SignInForm />}
    </View>
  );
}

function SignInForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInput>(null);
  const [resetting, setResetting] = useState(false);

  const submit = async () => {
    if (!EMAIL.test(email.trim())) return setError("Enter your email address.");
    if (mode === "up" && password.length < 8) return setError("Use at least 8 characters for your password.");
    if (!password) return setError("Enter your password.");
    setError(null);
    setBusy(true);
    try {
      await (mode === "in" ? signIn(email, password) : signUp(email, password));
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // A new account stays here: the sheet turns into "confirm your email"
      if (mode === "in") router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  const switchMode = (m: "in" | "up") => {
    setMode(m);
    setError(null);
  };

  if (resetting) return <ResetFlow initialEmail={email} onCancel={() => setResetting(false)} />;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Image source={SHIELD} style={s.shield} resizeMode="contain" accessible={false} />
        <Text style={s.title}>{mode === "in" ? "Welcome back" : "Create your account"}</Text>
        <Text style={s.lead}>Keep your scan history on every device. Scanning still works without an account.</Text>

        <ProviderButtons />
        <View style={s.or}>
          <View style={s.orLine} />
          <Text style={s.orText}>or use email</Text>
          <View style={s.orLine} />
        </View>

        <View style={s.segment} accessibilityRole="tablist">
          {(["in", "up"] as const).map((m) => (
            <Pressable key={m} onPress={() => switchMode(m)} style={[s.segItem, mode === m && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
              <Text style={[s.segText, mode === m && { color: "#fff" }]}>{m === "in" ? "Sign in" : "Create account"}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={s.label}>Email</Text>
        <TextInput
          value={email}
          onChangeText={(t) => (setEmail(t), setError(null))}
          placeholder="you@yourcompany.com"
          placeholderTextColor={color.inkDim}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          autoComplete="email"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          style={s.input}
          accessibilityLabel="Email"
        />
        <Text style={s.label}>Password</Text>
        <TextInput
          ref={passwordRef}
          value={password}
          onChangeText={(t) => (setPassword(t), setError(null))}
          placeholder={mode === "up" ? "At least 8 characters" : "Your password"}
          placeholderTextColor={color.inkDim}
          secureTextEntry
          textContentType={mode === "up" ? "newPassword" : "password"}
          autoComplete={mode === "up" ? "new-password" : "current-password"}
          returnKeyType="go"
          onSubmitEditing={submit}
          style={s.input}
          accessibilityLabel="Password"
        />
        {mode === "in" && (
          <Pressable onPress={() => setResetting(true)} style={s.forgot} hitSlop={8} accessibilityRole="button">
            <Text style={s.link}>Forgot password?</Text>
          </Pressable>
        )}
        {error && (
          <Text style={s.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        )}
        <PrimaryButton label={mode === "in" ? "Sign in" : "Create account"} busy={busy} onPress={submit} style={{ marginTop: 20 }} />
        <LegalLinks prefix={mode === "up" ? "By creating an account you agree to the" : "By continuing you agree to the"} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function LegalLinks({ prefix }: { prefix: string }) {
  return (
    <Text style={s.legal}>
      {prefix}{" "}
      <Text style={s.link} onPress={() => router.push("/terms")} accessibilityRole="link">
        Terms
      </Text>{" "}
      and{" "}
      <Text style={s.link} onPress={() => router.push("/privacy")} accessibilityRole="link">
        Privacy Policy
      </Text>
      .
    </Text>
  );
}

/** Forgot password: email → 6-digit code + new password → signed in. */
function ResetFlow({ initialEmail, onCancel }: { initialEmail: string; onCancel: () => void }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const send = async () => {
    if (!EMAIL.test(email.trim())) return setError("Enter your email address.");
    setError(null);
    setBusy(true);
    try {
      const r = await requestReset(email);
      setNote(r.message);
      setStep("code");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn’t send the code. Please try again.");
    }
    setBusy(false);
  };

  const reset = async () => {
    if (code.length !== 6) return setError("Enter the 6-digit code from the email.");
    if (password.length < 8) return setError("Use at least 8 characters for your new password.");
    setError(null);
    setBusy(true);
    try {
      await resetPassword(email, code, password);
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn’t reset your password. Please try again.");
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.stepIcon}>
          <Icon ios={step === "email" ? "key.fill" : "envelope.open.fill"} material={step === "email" ? "key" : "drafts"} size={26} color={color.accentSoft} />
        </View>
        <Text style={s.title}>{step === "email" ? "Reset your password" : "Check your email"}</Text>
        <Text style={s.lead}>
          {step === "email" ? "We’ll email you a 6-digit code to choose a new password." : note ?? "Enter the code we sent and choose a new password."}
        </Text>

        {step === "email" ? (
          <>
            <Text style={s.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={(t) => (setEmail(t), setError(null))}
              placeholder="you@yourcompany.com"
              placeholderTextColor={color.inkDim}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              returnKeyType="send"
              onSubmitEditing={send}
              style={s.input}
              accessibilityLabel="Email"
            />
          </>
        ) : (
          <>
            <Text style={s.label}>Code</Text>
            <CodeInput value={code} onChange={(v) => (setCode(v), setError(null))} error={!!error && code.length === 6} />
            <Text style={s.label}>New password</Text>
            <TextInput
              value={password}
              onChangeText={(t) => (setPassword(t), setError(null))}
              placeholder="At least 8 characters"
              placeholderTextColor={color.inkDim}
              secureTextEntry
              textContentType="newPassword"
              autoComplete="new-password"
              returnKeyType="go"
              onSubmitEditing={reset}
              style={s.input}
              accessibilityLabel="New password"
            />
          </>
        )}
        {error && (
          <Text style={s.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        )}
        <PrimaryButton label={step === "email" ? "Send code" : "Reset password"} busy={busy} onPress={step === "email" ? send : reset} style={{ marginTop: 20 }} />
        <View style={s.stepLinks}>
          {step === "code" && (
            <Pressable onPress={send} hitSlop={8} accessibilityRole="button">
              <Text style={s.link}>Send a new code</Text>
            </Pressable>
          )}
          <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button">
            <Text style={[s.link, { color: color.inkDim }]}>Back to sign in</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Shown after sign-up (and until done): prove the address with the emailed code. */
function VerifyCard({ email }: { email: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (v = code) => {
    if (v.length !== 6) return setError("Enter the 6-digit code from the email.");
    setError(null);
    setBusy(true);
    try {
      await verifyEmail(v);
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn’t verify. Please try again.");
    }
    setBusy(false);
  };

  return (
    <View style={s.verify}>
      <View style={s.verifyHead}>
        <Icon ios="envelope.badge" material="mark_email_unread" size={20} color={color.warn} />
        <Text style={s.verifyTitle}>Confirm your email</Text>
      </View>
      <Text style={s.verifyText}>
        We sent a 6-digit code to <Text style={{ color: "#fff" }}>{email}</Text>. It proves this address is yours, so you can always reset your password.
      </Text>
      <CodeInput value={code} onChange={(v) => (setCode(v), setError(null))} onComplete={submit} error={!!error} />
      {error && <Text style={s.error}>{error}</Text>}
      <PrimaryButton label="Confirm email" busy={busy} onPress={() => submit()} style={{ marginTop: 14 }} />
      <Pressable
        onPress={() => resendVerification().then(() => setSent(true), () => setError("Couldn’t send a new code. Please try again."))}
        hitSlop={8}
        style={{ alignSelf: "center", marginTop: 12 }}
        accessibilityRole="button"
      >
        <Text style={s.link}>{sent ? "New code sent" : "Send a new code"}</Text>
      </Pressable>
    </View>
  );
}

const OTHERS = [
  { id: "google", label: "Continue with Google", mark: <GoogleMark size={20} />, glow: "66,133,244" },
  { id: "github", label: "Continue with GitHub", mark: <GitHubMark size={19} />, glow: "255,255,255" },
] as const;
type Option = (typeof OTHERS)[number];

/**
 * One provider: mark in its own tile, a shine that sweeps across on press and an
 * arrow that nudges forward (adapted from 21st.dev "Sign In Card" hover sweep).
 */
function ProviderButton({ o, busy, dimmed, onPress }: { o: Option; busy: boolean; dimmed: boolean; onPress: () => void }) {
  const [w, setW] = useState(0);
  const [sweep] = useState(() => new Animated.Value(0));
  const [press] = useState(() => new Animated.Value(0));
  const pressIn = () => {
    sweep.setValue(0);
    Animated.parallel([
      Animated.timing(sweep, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: !isWeb }),
      Animated.spring(press, { toValue: 1, speed: 40, bounciness: 0, useNativeDriver: !isWeb }),
    ]).start();
  };
  const pressOut = () => Animated.spring(press, { toValue: 0, speed: 30, bounciness: 6, useNativeDriver: !isWeb }).start();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={o.label}
      accessibilityState={{ busy }}
    >
      <Animated.View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[s.provider, dimmed && { opacity: 0.45 }, { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.975] }) }] }]}
      >
        {/* Brand-coloured light pooled behind the mark */}
        <View pointerEvents="none" style={[s.providerGlow, gradient(`radial-gradient(circle 60px at 0% 50%, rgba(${o.glow},0.20) 0%, rgba(${o.glow},0) 100%)`)]} />
        <View style={[s.markTile, o.id === "google" && { backgroundColor: "#fff" }]}>{busy ? <ActivityIndicator color={o.id === "google" ? "#000" : "#fff"} size="small" /> : o.mark}</View>
        <Text style={s.providerText} numberOfLines={1}>
          {o.label}
        </Text>
        <Animated.View style={{ marginLeft: "auto", transform: [{ translateX: press.interpolate({ inputRange: [0, 1], outputRange: [0, 4] }) }] }}>
          <Icon ios="arrow.right" material="arrow_forward" size={16} color={color.inkDim} />
        </Animated.View>
        {w > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              s.shine,
              gradient("linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0) 100%)"),
              { opacity: sweep.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.6, w] }) }] },
            ]}
          />
        )}
      </Animated.View>
    </Pressable>
  );
}

/**
 * Only the options this server has set up. In development every option shows,
 * so a missing setup explains itself instead of silently disappearing.
 */
function ProviderButtons() {
  const [error, onError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<Provider[] | null>(null);
  // null until checked; false on Android/web, or where the native module is missing (some Expo Go builds)
  const [apple, setApple] = useState<boolean | null>(Platform.OS === "ios" ? null : false);
  const [busy, setBusy] = useState<Provider | null>(null);

  useEffect(() => {
    loadProviders().then((p) => {
      if (__DEV__) console.log("[signin] server providers:", JSON.stringify(p)); // TEMP diagnostics
      setEnabled(p);
    });
    if (Platform.OS === "ios")
      AppleAuthentication.isAvailableAsync().then(
        (ok) => {
          if (__DEV__) console.log("[signin] Apple available on this device:", ok, "iOS", Platform.Version); // TEMP diagnostics
          setApple(ok);
        },
        (e) => {
          if (__DEV__) console.log("[signin] Apple availability check failed:", String(e)); // TEMP diagnostics
          setApple(false);
        },
      );
  }, []);

  const shown = (p: Provider) => __DEV__ || enabled?.includes(p);

  const run = async (p: Provider) => {
    if (!enabled?.includes(p)) {
      return onError(`${p === "github" ? "GitHub" : p[0].toUpperCase() + p.slice(1)} sign-in isn’t set up on this server yet. Add its keys to the server’s .env (see .env.example).`);
    }
    onError(null);
    setBusy(p);
    try {
      await (p === "apple" ? signInWithApple() : signInWith(p));
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
    } catch (e) {
      if (!(e instanceof SignInCancelled)) onError(e instanceof ApiError ? e.message : "Sign-in failed. Please try again.");
      setBusy(null);
    }
  };

  if (enabled === null || apple === null) return <ActivityIndicator color={color.inkDim} style={{ height: 50 }} />;
  return (
    <BeamCard style={{ gap: 10 }}>
      {apple && shown("apple") && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={radius.control + 2}
          style={{ width: "100%", height: 54, opacity: busy && busy !== "apple" ? 0.45 : 1 }}
          onPress={() => !busy && run("apple")}
        />
      )}
      {__DEV__ && Platform.OS === "ios" && !apple && (
        <Text style={s.devNote}>Sign in with Apple isn’t included in the Expo Go app on this iPhone. It works in a development or App Store build of MailGuard.</Text>
      )}
      {OTHERS.filter((o) => shown(o.id)).map((o) => (
        <ProviderButton key={o.id} o={o} busy={busy === o.id} dimmed={!!busy && busy !== o.id} onPress={() => !busy && run(o.id)} />
      ))}
      {error && (
        <Text style={[s.error, { marginTop: 2 }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </BeamCard>
  );
}

function SignedIn({ email, verified }: { email: string; verified: boolean }) {
  const [busy, setBusy] = useState(false);

  const confirmDelete = () => {
    const run = async () => {
      setBusy(true);
      try {
        await deleteAccount();
        router.back();
      } catch (e) {
        setBusy(false);
        const msg = e instanceof ApiError ? e.message : "Couldn’t delete your account. Please try again.";
        if (isWeb) window.alert(msg);
        else Alert.alert("Delete failed", msg);
      }
    };
    const text = "This deletes your account and synced history. Scans on this device stay.";
    if (isWeb) {
      if (window.confirm(text)) run();
    } else {
      Alert.alert("Delete account?", text, [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: run },
      ]);
    }
  };

  return (
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.avatar}>
        <Text style={s.avatarText}>{email[0]?.toUpperCase()}</Text>
      </View>
      <Text style={[s.title, { fontSize: 22 }]} numberOfLines={1}>
        {email}
      </Text>
      <View style={s.syncRow}>
        <Icon ios="checkmark.icloud" material="cloud_done" size={16} color={color.pass} />
        <Text style={s.syncText}>History syncs across your devices</Text>
      </View>

      {!verified && <VerifyCard email={email} />}

      <View style={s.group}>
        <Tap onPress={() => signOut().then(() => router.back())} style={s.groupRow} accessibilityRole="button">
          <Icon ios="rectangle.portrait.and.arrow.right" material="logout" size={18} color={color.accentSoft} />
          <Text style={s.groupText}>Sign out</Text>
        </Tap>
        <Tap onPress={confirmDelete} disabled={busy} style={[s.groupRow, s.groupDivider]} accessibilityRole="button">
          <Icon ios="trash" material="delete" size={18} color={color.fail} />
          <Text style={[s.groupText, { color: color.fail }]}>Delete account</Text>
          {busy && <ActivityIndicator color={color.fail} style={{ marginLeft: "auto" }} />}
        </Tap>
      </View>
      <View style={s.stepLinks}>
        <Pressable onPress={() => router.push("/privacy")} hitSlop={8} accessibilityRole="link">
          <Text style={[s.link, { color: color.inkDim }]}>Privacy Policy</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/terms")} hitSlop={8} accessibilityRole="link">
          <Text style={[s.link, { color: color.inkDim }]}>Terms of Use</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void, overflow: "hidden" },
  glow: { position: "absolute", width: 480, height: 480, top: -140, left: "50%", marginLeft: -240 },
  close: { position: "absolute", top: 14, right: 16, zIndex: 2, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceHigh },
  content: { width: "100%", maxWidth: 460, alignSelf: "center", paddingHorizontal: 22, paddingTop: 28, paddingBottom: 40 },
  shield: { width: 96, height: 96, alignSelf: "center" },
  title: { ...font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5, color: "#fff", textAlign: "center", marginTop: 8 },
  lead: { ...type.small, textAlign: "center", marginTop: 8, marginBottom: 24, paddingHorizontal: 8 },
  or: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 22, marginBottom: 16 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: color.lineStrong },
  orText: { ...font.body, fontSize: 13, color: color.inkDim },
  provider: { flexDirection: "row", alignItems: "center", gap: 12, height: 54, paddingLeft: 8, paddingRight: 16, borderRadius: radius.control + 2, backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong, overflow: "hidden" },
  providerGlow: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  markTile: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)" },
  providerText: { ...font.bodySemi, flexShrink: 1, fontSize: 16, color: "#fff" },
  shine: { position: "absolute", top: 0, bottom: 0, left: 0, width: "60%" },
  devNote: { ...font.body, fontSize: 13, lineHeight: 18, color: color.warn },
  forgot: { alignSelf: "flex-end", marginTop: 10 },
  link: { ...font.bodySemi, fontSize: 14, color: color.accentSoft },
  legal: { ...type.caption, textAlign: "center", marginTop: 16, lineHeight: 18 },
  stepIcon: { alignSelf: "center", width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(47,107,255,0.14)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(122,162,255,0.4)", marginTop: 8 },
  stepLinks: { flexDirection: "row", justifyContent: "center", gap: 24, marginTop: 16 },
  verify: { marginTop: 24, padding: 16, borderRadius: radius.card, backgroundColor: "rgba(255,214,10,0.06)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,214,10,0.3)" },
  verifyHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  verifyTitle: { ...font.bodySemi, fontSize: 17, color: "#fff" },
  verifyText: { ...font.body, fontSize: 14, lineHeight: 19, color: color.inkMuted, marginTop: 6, marginBottom: 14 },
  segment: { flexDirection: "row", padding: 3, borderRadius: radius.control, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line, marginBottom: 18 },
  segItem: { flex: 1, height: 36, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  segText: { ...font.bodySemi, fontSize: 14, color: color.inkDim },
  label: { ...font.bodySemi, fontSize: 13, color: color.inkMuted, marginTop: 12, marginBottom: 6 },
  input: { ...font.body, height: 50, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: "#0a0b0e", borderWidth: 1, borderColor: color.lineStrong, color: "#fff", fontSize: 16 },
  error: { ...font.body, fontSize: 13.5, color: color.fail, marginTop: 12 },
  avatar: { alignSelf: "center", width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(47,107,255,0.16)", borderWidth: 1, borderColor: "rgba(122,162,255,0.45)", marginTop: 12 },
  avatarText: { ...font.display, fontSize: 30, color: color.accentSoft },
  syncRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 10 },
  syncText: { ...font.body, fontSize: 14, color: color.inkMuted },
  group: { marginTop: 30, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line, overflow: "hidden" },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 12, height: 54, paddingHorizontal: 16 },
  groupDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  groupText: { ...font.bodySemi, fontSize: 16, color: "#fff" },
});
