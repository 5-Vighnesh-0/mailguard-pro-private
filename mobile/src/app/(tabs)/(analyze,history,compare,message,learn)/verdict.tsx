import { Stack, router } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../../components/Icon";
import { Reveal } from "../../../components/Reveal";
import { Heading, SecondaryButton, Tap } from "../../../components/ui";
import { openReport } from "../../../lib/nav";
import { color, font, radius, severityColor, type } from "../../../lib/theme";
import type { EmailVerdict } from "../../../lib/types";
import { lastVerdict } from "../../../lib/verdict";

// Same wording as frontend/src/pages/Verdict.tsx
const VERDICTS: Record<EmailVerdict["verdict"], { title: string; tone: string; action: string }> = {
  "LIKELY SPAM": { title: "Likely phishing or spam", tone: color.fail, action: "Don't click links or reply. Report it to your security team and delete it." },
  SUSPICIOUS: { title: "Suspicious message", tone: color.accentSoft, action: "Verify the sender through another channel before acting on this message." },
  CAUTION: { title: "Proceed with caution", tone: color.warn, action: "Double-check links and the sender address before interacting." },
  "LIKELY GENUINE": { title: "Likely genuine", tone: color.pass, action: "No action needed. Normal care applies." },
};

/**
 * Message check result, on its own screen so the verdict is the first thing you see; Back returns
 * to the pasted message, unchanged, to edit and analyze again (the website's /message/verdict).
 */
export default function VerdictScreen() {
  const headerHeight = useHeaderHeight();
  const v = lastVerdict();
  return (
    <ScrollView contentContainerStyle={[s.content, { paddingTop: headerHeight + 12 }]} scrollIndicatorInsets={{ top: headerHeight }}>
      <Stack.Screen options={{ title: "Verdict" }} />
      {v ? (
        <Reveal>
          <Verdict v={v} />
          <SecondaryButton label="Check another message" onPress={() => router.back()} style={{ marginTop: 14 }} />
        </Reveal>
      ) : (
        <View style={{ alignItems: "center", gap: 14, paddingTop: 40 }}>
          <Text style={type.heading}>No message analyzed</Text>
          <SecondaryButton label="Go to Message check" onPress={() => router.navigate("/message")} />
        </View>
      )}
    </ScrollView>
  );
}

// Same rules as authState in frontend/src/pages/Verdict.tsx: only results
// from a trusted Authentication-Results header count
function authState(result: string | null | undefined) {
  if (!result) return { r: "no result", c: color.inkDim };
  if (result === "pass") return { r: result, c: color.pass };
  if (result === "softfail" || result === "neutral") return { r: result, c: color.warn };
  if (result === "none") return { r: result, c: color.inkDim };
  return { r: result, c: color.fail };
}

function Verdict({ v }: { v: EmailVerdict }) {
  const meta = VERDICTS[v.verdict];
  const auth = [
    ["SPF", authState(v.auth_details?.spf)],
    ["DKIM", authState(v.auth_details?.dkim)],
    ["DMARC", authState(v.auth_details?.dmarc)],
  ] as const;
  const signals = [...(v.signals ?? [])].sort((a, b) => b.points - a.points);

  return (
    <View>
      <View style={[s.card, { borderColor: meta.tone }]}>
        <Text style={[s.verdictLabel, { color: meta.tone }]}>{v.verdict}</Text>
        <Text style={s.verdictTitle}>{meta.title}</Text>
        <Text style={[s.small, { marginTop: 6 }]}>{meta.action}</Text>
        <View style={s.scoreRow}>
          <Text style={s.small}>
            Risk score <Text style={{ color: meta.tone, ...font.monoBold }}>{v.spam_score}</Text>/100
          </Text>
          <Text style={s.small}>
            Sender trust <Text style={{ color: color.ink, ...font.mono }}>{v.trust_score}</Text>
          </Text>
        </View>
      </View>

      <Heading>Authentication</Heading>
      <View style={s.authRow}>
        {auth.map(([name, st]) => (
          <View key={name} style={s.authPill}>
            <Text style={s.authName}>{name}</Text>
            <Text style={[s.authResult, { color: st.c }]}>{st.r}</Text>
          </View>
        ))}
      </View>
      {!!v.auth_details?.forged_headers && (
        <Text style={[s.small, { marginTop: 8, color: color.fail }]}>
          {v.auth_details.forged_headers} forged Authentication-Results header{v.auth_details.forged_headers > 1 ? "s" : ""} ignored: the sender added it to fake a pass or fail.
        </Text>
      )}
      {v.auth_details?.trust === "unverified" && (
        <Text style={[s.small, { marginTop: 8, color: color.warn }]}>These results weren’t added by a server we could identify, so treat them with care.</Text>
      )}

      <Heading>Message</Heading>
      <View style={s.card}>
        {(
          [
            ["From", v.parsed.from],
            ["Reply-To", v.parsed.reply_to],
            ["Return-Path", v.parsed.return_path],
            ["Subject", v.parsed.subject],
          ] as const
        )
          .filter(([, val]) => !!val)
          .map(([k, val], i) => (
            <View key={k} style={[{ paddingVertical: 8 }, i > 0 && s.divider]}>
              <Text style={s.helpClient}>{k}</Text>
              <Text style={[s.small, { ...font.mono, color: color.ink }]} selectable>
                {val}
              </Text>
            </View>
          ))}
      </View>

      <Heading>Signals{signals.length ? ` · ${signals.length}` : ""}</Heading>
      {signals.length === 0 ? (
        <View style={s.card}>
          <Text style={s.small}>No warning signs found.</Text>
        </View>
      ) : (
        signals.map((sig, i) => (
          // ids repeat (one per matched subject keyword), so add the index
          <View key={`${sig.id}-${i}`} style={[s.card, { marginBottom: 10 }]}>
            <View style={s.sigHead}>
              <View style={[s.dot, { backgroundColor: severityColor(sig.severity) }]} />
              <Text style={[s.sigSeverity, { color: severityColor(sig.severity) }]}>{sig.severity}</Text>
              <Text style={s.sigPoints}>+{sig.points}</Text>
            </View>
            <Text style={s.sigTitle}>{sig.title}</Text>
            <Text style={[s.small, { marginTop: 4 }]}>{sig.detail}</Text>
            {!!sig.evidence && (
              <Text style={s.evidence} numberOfLines={3}>
                {sig.evidence}
              </Text>
            )}
          </View>
        ))
      )}

      {!!v.sender_domain && (
        <Tap onPress={() => openReport(v.sender_domain)} style={s.ghostWide} accessibilityRole="button">
          <Text style={s.ghostText}>Scan {v.sender_domain}’s email security</Text>
          <Icon ios="arrow.right" material="arrow_forward" size={15} color={color.accentSoft} />
        </Tap>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  content: { width: "100%", maxWidth: 620, alignSelf: "center", padding: 20, paddingBottom: 48 },
  ghostWide: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, marginTop: 22, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.4)", backgroundColor: "rgba(212,255,63,0.08)" },
  ghostText: { ...font.bodySemi, fontSize: 14, color: color.accentSoft },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  helpClient: { ...font.bodySemi, fontSize: 12.5, color: color.inkDim, marginBottom: 2 },
  small: { ...type.small },
  verdictLabel: { ...font.monoBold, fontSize: 11.5, letterSpacing: 0.6 },
  verdictTitle: { ...type.title, fontSize: 26, marginTop: 8 },
  scoreRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  authRow: { flexDirection: "row", gap: 8 },
  authPill: { flex: 1, padding: 12, borderRadius: radius.control, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  authName: { ...font.bodySemi, fontSize: 12, color: color.inkDim },
  authResult: { ...font.monoBold, fontSize: 14, marginTop: 4 },
  sigHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  sigSeverity: { ...font.bodySemi, fontSize: 12, flex: 1, textTransform: "capitalize" },
  sigPoints: { ...font.mono, fontSize: 12, color: color.inkDim },
  sigTitle: { ...font.display, fontSize: 17, lineHeight: 22, color: color.ink, marginTop: 6 },
  evidence: { ...font.mono, fontSize: 11.5, color: color.inkMuted, marginTop: 10, padding: 9, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.4)" },
});
