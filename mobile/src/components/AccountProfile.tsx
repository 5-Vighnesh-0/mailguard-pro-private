import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { changePassword, deleteAccount, refreshUser, signOut, updateName } from "../lib/account";
import { ApiError, type Account } from "../lib/api";
import { color, font, gradient, isWeb, radius, type } from "../lib/theme";
import { GitHubMark, GoogleMark } from "./BrandIcons";
import { CountUp } from "./CountUp";
import { Icon } from "./Icon";
import { PrimaryButton } from "./ui";

const METHOD_LABEL: Record<string, string> = { password: "Email & password", google: "Google", github: "GitHub", apple: "Apple" };

const initials = (user: Account) =>
  (user.name ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || user.email[0]!.toUpperCase();

const since = (ts?: number) => (ts ? new Date(ts * 1000).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : null);

function notify(title: string, msg: string) {
  if (isWeb) window.alert(msg);
  else Alert.alert(title, msg);
}

/** Signed-in account: profile, sign-in & security, and the account actions. */
export function AccountProfile({ user, verifySlot }: { user: Account; verifySlot?: ReactNode }) {
  // Pull fresh stats and methods each time the sheet opens (scans made since sign-in, a new linked login)
  useEffect(() => {
    refreshUser().catch(() => {});
  }, []);

  const methods = user.methods ?? [];
  const hasPassword = methods.includes("password");

  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {/* Header */}
      <View style={[s.avatarRing, gradient("linear-gradient(135deg, #e3ff80 0%, #d4ff3f 55%, #7dd3fc 100%)")]}>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{initials(user)}</Text>
        </View>
      </View>
      <Text style={s.name} numberOfLines={1}>
        {user.name ?? "Your account"}
      </Text>
      <Text style={s.email} numberOfLines={1}>
        {user.email}
      </Text>
      <View style={s.badges}>
        <View style={[s.badge, user.verified ? s.badgeOk : s.badgeWarn]}>
          <Icon ios={user.verified ? "checkmark.seal.fill" : "exclamationmark.circle"} material={user.verified ? "verified" : "error"} size={13} color={user.verified ? color.pass : color.warn} />
          <Text style={[s.badgeText, { color: user.verified ? color.pass : color.warn }]}>{user.verified ? "Verified" : "Not verified"}</Text>
        </View>
        {since(user.created_at) && (
          <View style={s.badge}>
            <Icon ios="calendar" material="calendar_today" size={13} color={color.inkDim} />
            <Text style={s.badgeText}>Since {since(user.created_at)}</Text>
          </View>
        )}
      </View>

      {/* Stats */}
      <View style={s.stats}>
        <View style={s.stat}>
          <CountUp value={user.scans ?? 0} style={s.statValue} />
          <Text style={s.statLabel}>{user.scans === 1 ? "Domain synced" : "Domains synced"}</Text>
        </View>
        <View style={s.stat}>
          <CountUp value={methods.length} style={s.statValue} />
          <Text style={s.statLabel}>{methods.length === 1 ? "Sign-in method" : "Sign-in methods"}</Text>
        </View>
      </View>

      {verifySlot}

      <Section title="Profile">
        <NameRow name={user.name ?? ""} />
        <Row icon={<Icon ios="envelope" material="mail" size={17} color={color.accentSoft} />} label="Email" value={user.email} divider />
      </Section>

      <Section title="Sign-in & security">
        {methods.map((m, i) => (
          <Row key={m} icon={<MethodIcon method={m} />} label={METHOD_LABEL[m] ?? m} value="Connected" valueColor={color.pass} divider={i > 0} />
        ))}
        <PasswordRow hasPassword={hasPassword} divider={methods.length > 0} />
      </Section>

      <Section title="About">
        <Row icon={<Icon ios="hand.raised" material="privacy_tip" size={17} color={color.inkMuted} />} label="Privacy Policy" chevron onPress={() => router.push("/privacy")} />
        <Row icon={<Icon ios="doc.text" material="description" size={17} color={color.inkMuted} />} label="Terms of Use" chevron onPress={() => router.push("/terms")} divider />
      </Section>

      <AccountActions />
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <Text style={s.sectionTitle}>{title.toUpperCase()}</Text>
      <View style={s.group}>{children}</View>
    </View>
  );
}

function Row({ icon, label, value, valueColor, chevron, divider, onPress }: { icon: ReactNode; label: string; value?: string; valueColor?: string; chevron?: boolean; divider?: boolean; onPress?: () => void }) {
  const body = (
    <>
      <View style={s.rowIcon}>{icon}</View>
      <Text style={s.rowLabel}>{label}</Text>
      {value != null && (
        <Text style={[s.rowValue, valueColor ? { color: valueColor } : null]} numberOfLines={1}>
          {value}
        </Text>
      )}
      {chevron && <Icon ios="chevron.right" material="chevron_right" size={14} color={color.inkDim} />}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, divider && s.divider, pressed && s.rowPressed]} accessibilityRole="button" accessibilityLabel={label}>
      {body}
    </Pressable>
  ) : (
    <View style={[s.row, divider && s.divider]} accessible accessibilityLabel={value ? `${label}: ${value}` : label}>
      {body}
    </View>
  );
}

function MethodIcon({ method }: { method: string }) {
  if (method === "google") return <GoogleMark size={17} />;
  if (method === "github") return <GitHubMark size={17} />;
  if (method === "apple") return <Icon ios="apple.logo" material="smartphone" size={17} color={color.ink} />;
  return <Icon ios="key.fill" material="key" size={16} color={color.accentSoft} />;
}

/** Display name, edited in place. */
function NameRow({ name }: { name: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateName(value);
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setEditing(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn’t save your name. Please try again.");
    }
    setBusy(false);
  };

  if (!editing) {
    return (
      <Row
        icon={<Icon ios="person.crop.circle" material="account_circle" size={18} color={color.accentSoft} />}
        label="Display name"
        value={name || "Add"}
        valueColor={name ? undefined : color.accentSoft}
        chevron
        onPress={() => {
          setValue(name);
          setEditing(true);
        }}
      />
    );
  }
  return (
    <View style={s.editor}>
      <Text style={s.editorLabel}>Display name</Text>
      <TextInput
        value={value}
        onChangeText={(t) => (setValue(t), setError(null))}
        placeholder="Your name"
        placeholderTextColor={color.inkDim}
        autoFocus
        maxLength={40}
        textContentType="name"
        autoComplete="name"
        returnKeyType="done"
        onSubmitEditing={save}
        style={s.input}
        accessibilityLabel="Display name"
      />
      {error && <Text style={s.error}>{error}</Text>}
      <View style={s.editorActions}>
        <Pressable onPress={() => setEditing(false)} hitSlop={8} accessibilityRole="button">
          <Text style={s.cancel}>Cancel</Text>
        </Pressable>
        <PrimaryButton label="Save" busy={busy} onPress={save} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** Change the password, or set one when the account only uses Google/GitHub/Apple. */
function PasswordRow({ hasPassword, divider }: { hasPassword: boolean; divider: boolean }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = hasPassword ? "Change password" : "Set a password";

  const save = async () => {
    if (hasPassword && !current) return setError("Enter your current password.");
    if (next.length < 8) return setError("Use at least 8 characters for the new password.");
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setOpen(false);
      setCurrent("");
      setNext("");
      notify("Password saved", hasPassword ? "Your password was changed. Other devices were signed out." : "You can now also sign in with your email and this password.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn’t save the password. Please try again.");
    }
    setBusy(false);
  };

  if (!open) {
    return <Row icon={<Icon ios="lock.rotation" material="lock_reset" size={17} color={color.accentSoft} />} label={label} chevron divider={divider} onPress={() => setOpen(true)} />;
  }
  return (
    <View style={[s.editor, divider && s.divider]}>
      <Text style={s.editorLabel}>{label}</Text>
      {hasPassword && (
        <TextInput
          value={current}
          onChangeText={(t) => (setCurrent(t), setError(null))}
          placeholder="Current password"
          placeholderTextColor={color.inkDim}
          secureTextEntry
          textContentType="password"
          autoComplete="current-password"
          style={s.input}
          accessibilityLabel="Current password"
        />
      )}
      <TextInput
        value={next}
        onChangeText={(t) => (setNext(t), setError(null))}
        placeholder="New password (8+ characters)"
        placeholderTextColor={color.inkDim}
        secureTextEntry
        textContentType="newPassword"
        autoComplete="new-password"
        returnKeyType="done"
        onSubmitEditing={save}
        style={[s.input, hasPassword && { marginTop: 8 }]}
        accessibilityLabel="New password"
      />
      {error && <Text style={s.error}>{error}</Text>}
      <View style={s.editorActions}>
        <Pressable onPress={() => (setOpen(false), setError(null))} hitSlop={8} accessibilityRole="button">
          <Text style={s.cancel}>Cancel</Text>
        </Pressable>
        <PrimaryButton label="Save password" busy={busy} onPress={save} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

function AccountActions() {
  const [busy, setBusy] = useState(false);

  const confirmDelete = () => {
    const run = async () => {
      setBusy(true);
      try {
        await deleteAccount();
        router.back();
      } catch (e) {
        setBusy(false);
        notify("Delete failed", e instanceof ApiError ? e.message : "Couldn’t delete your account. Please try again.");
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
    <View style={[s.group, { marginTop: 26 }]}>
      <Pressable onPress={() => signOut().then(() => router.back())} style={({ pressed }) => [s.row, pressed && s.rowPressed]} accessibilityRole="button">
        <View style={s.rowIcon}>
          <Icon ios="rectangle.portrait.and.arrow.right" material="logout" size={17} color={color.accentSoft} />
        </View>
        <Text style={s.rowLabel}>Sign out</Text>
      </Pressable>
      <Pressable onPress={confirmDelete} disabled={busy} style={({ pressed }) => [s.row, s.divider, pressed && s.rowPressed]} accessibilityRole="button">
        <View style={s.rowIcon}>
          <Icon ios="trash" material="delete" size={17} color={color.fail} />
        </View>
        <Text style={[s.rowLabel, { color: color.fail }]}>Delete account</Text>
        {busy && <ActivityIndicator color={color.fail} />}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  content: { width: "100%", maxWidth: 480, alignSelf: "center", paddingHorizontal: 20, paddingTop: 30, paddingBottom: 48 },
  avatarRing: { alignSelf: "center", width: 88, height: 88, borderRadius: 44, padding: 2.5, marginTop: 10 },
  avatar: { flex: 1, borderRadius: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#0b0c09" },
  avatarText: { ...font.display, fontSize: 32, letterSpacing: -0.5, color: color.ink },
  name: { ...font.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.4, color: color.ink, textAlign: "center", marginTop: 14 },
  email: { ...font.body, fontSize: 14.5, color: color.inkDim, textAlign: "center", marginTop: 2 },
  badges: { flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 12, flexWrap: "wrap" },
  badge: { flexDirection: "row", alignItems: "center", gap: 5, height: 26, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: color.surfaceHigh },
  badgeOk: { backgroundColor: "rgba(74,222,128,0.12)" },
  badgeWarn: { backgroundColor: "rgba(251,191,36,0.10)" },
  badgeText: { ...font.bodySemi, fontSize: 12.5, color: color.inkMuted },
  stats: { flexDirection: "row", gap: 10, marginTop: 22 },
  stat: { flex: 1, paddingVertical: 14, paddingHorizontal: 14, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  statValue: { ...font.display, fontSize: 26, color: color.ink, fontVariant: ["tabular-nums"] },
  statLabel: { ...type.caption, marginTop: 2 },
  sectionTitle: { ...font.bodySemi, fontSize: 12, letterSpacing: 1, color: color.inkDim, marginBottom: 8, marginLeft: 4 },
  group: { borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 14 },
  rowPressed: { backgroundColor: "rgba(255,255,255,0.04)" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowIcon: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  rowLabel: { ...font.bodySemi, flex: 1, fontSize: 15.5, color: color.ink },
  rowValue: { ...font.body, maxWidth: "50%", fontSize: 14.5, color: color.inkDim },
  editor: { padding: 14 },
  editorLabel: { ...font.bodySemi, fontSize: 13, color: color.inkMuted, marginBottom: 8 },
  input: { ...font.body, height: 48, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: "#000000", borderWidth: 1, borderColor: color.lineStrong, color: color.ink, fontSize: 16 },
  error: { ...font.body, fontSize: 13, color: color.fail, marginTop: 8 },
  editorActions: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 12 },
  cancel: { ...font.bodySemi, fontSize: 15, color: color.inkDim, paddingHorizontal: 6 },
});
