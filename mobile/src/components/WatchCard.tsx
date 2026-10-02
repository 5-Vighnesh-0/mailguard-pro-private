import * as Haptics from "expo-haptics";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { session, useAccount } from "../lib/account";
import { api, ApiError } from "../lib/api";
import { color, font, isWeb, radius } from "../lib/theme";
import { Icon } from "./Icon";
import { PrimaryButton } from "./ui";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Monitoring: the backend checks the domain every 24h and emails when SPF,
 * DKIM, DMARC, MX, DNSSEC, MTA-STS, DANE, TLS-RPT, BIMI or blocklistings
 * change. Double opt-in, so nothing is sent until the address confirms.
 */
export function WatchCard({ domain }: { domain: string }) {
  const [email, setEmail] = useState(() => session().user?.email ?? "");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const { user } = useAccount();

  const submit = async () => {
    if (!EMAIL.test(email.trim())) return setError("Enter the email address to send alerts to.");
    setError(null);
    setState("busy");
    try {
      await api.monitor(domain, email.trim());
      setState("sent");
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      setState("idle");
      setError(e instanceof ApiError ? e.message : "Couldn’t start monitoring. Please try again.");
    }
  };

  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.iconTile}>
          <Icon ios="bell.badge" material="notifications_active" size={19} color={color.accentSoft} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Watch {domain}</Text>
          <Text style={s.sub}>We check it every day and email you if anything changes or breaks.</Text>
        </View>
      </View>
      {!user ? (
        <PrimaryButton label="Sign in to get alerts" onPress={() => router.push("/account")} />
      ) : state === "sent" ? (
        <View style={s.sent} accessibilityLiveRegion="polite">
          <Icon ios="envelope.badge" material="mark_email_read" size={18} color={color.pass} />
          <Text style={s.sentText}>Check {email.trim()} and tap the confirmation link to start alerts.</Text>
        </View>
      ) : (
        <>
          <TextInput
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setError(null);
            }}
            placeholder="you@yourcompany.com"
            placeholderTextColor={color.inkDim}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="done"
            onSubmitEditing={submit}
            style={[s.input, error ? { borderColor: color.fail } : null]}
            accessibilityLabel="Email address for alerts"
          />
          {error && <Text style={s.error}>{error}</Text>}
          <PrimaryButton label="Watch this domain" busy={state === "busy"} onPress={submit} style={{ marginTop: 12 }} />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, borderRadius: 18, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  head: { flexDirection: "row", gap: 14, alignItems: "flex-start", marginBottom: 14 },
  iconTile: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(47,107,255,0.14)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(47,107,255,0.4)" },
  title: { ...font.bodySemi, fontSize: 17, color: "#fff" },
  sub: { ...font.body, fontSize: 13.5, lineHeight: 18, color: color.inkDim, marginTop: 3 },
  input: { ...font.body, height: 48, minWidth: 0, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: "#0a0b0e", borderWidth: 1, borderColor: color.lineStrong, color: "#fff", fontSize: 16 },
  error: { ...font.body, fontSize: 13, color: color.fail, marginTop: 8 },
  sent: { flexDirection: "row", gap: 10, alignItems: "center", padding: 12, borderRadius: 12, backgroundColor: "rgba(52,199,89,0.10)", borderWidth: 1, borderColor: "rgba(52,199,89,0.28)" },
  sentText: { ...font.body, flex: 1, fontSize: 14, lineHeight: 19, color: color.pass },
});
