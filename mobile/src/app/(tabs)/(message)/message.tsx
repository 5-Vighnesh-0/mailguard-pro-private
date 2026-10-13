import * as Clipboard from "expo-clipboard";
import { useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollWords, STAGE, StageHero } from "../../../components/Stage";
import { Icon } from "../../../components/Icon";
import { Reveal } from "../../../components/Reveal";
import { SignInGate } from "../../../components/SignInGate";
import { Heading, PrimaryButton, Tap } from "../../../components/ui";
import { useAccount } from "../../../lib/account";
import { api, ApiError } from "../../../lib/api";
import { openReport } from "../../../lib/nav";
import { HEADER_HELP, SAMPLE_PHISH } from "../../../lib/samples";
import { color, font, isWeb, radius, severityColor, type } from "../../../lib/theme";
import type { EmailVerdict } from "../../../lib/types";

// Same wording as frontend/src/pages/Verdict.tsx
const VERDICTS: Record<EmailVerdict["verdict"], { title: string; tone: string; action: string }> = {
  "LIKELY SPAM": { title: "Likely phishing or spam", tone: color.fail, action: "Don't click links or reply. Report it to your security team and delete it." },
  SUSPICIOUS: { title: "Suspicious message", tone: color.accentSoft, action: "Verify the sender through another channel before acting on this message." },
  CAUTION: { title: "Proceed with caution", tone: color.warn, action: "Double-check links and the sender address before interacting." },
  "LIKELY GENUINE": { title: "Likely genuine", tone: color.pass, action: "No action needed. Normal care applies." },
};

const MAX_BYTES = 256 * 1024;

export default function MessageCheck() {
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EmailVerdict | null>(null);
  const [help, setHelp] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const { user } = useAccount();
  const [scrollY] = useState(() => new Animated.Value(0));

  const analyze = async (text = raw) => {
    if (!text.trim()) return setError("Paste the full message source, including headers.");
    if (text.length > MAX_BYTES) return setError("That message is too large (max 256 KB).");
    setError(null);
    setBusy(true);
    try {
      setResult(await api.analyzeEmail(text));
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) {
      setRaw(text);
      setResult(null);
    }
  };

  if (!user) {
    return (
      <View style={s.screen}>
        <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
          <SignInGate title="Check a suspicious email" body="Paste any message and we’ll tell you if it’s phishing, spoofed or safe. Sign in to use it." image={STAGE.message} word="Message" />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={s.screen}>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <Animated.ScrollView
          ref={scroll}
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
        >
          <StageHero image={STAGE.message} word="Message" scrollY={scrollY} focusY={0.15} eyebrow="Not stored · Instant verdict" lead="Paste a suspicious email’s full source. MailGuard reads its authentication results and content for phishing signs. Nothing is stored." />

          <View style={s.actions}>
            <Tap onPress={paste} style={s.ghost} accessibilityRole="button">
              <Icon ios="doc.on.clipboard" material="content_paste" size={16} color={color.accentSoft} />
              <Text style={s.ghostText}>Paste</Text>
            </Tap>
            <Tap
              accessibilityRole="button"
              onPress={() => {
                setRaw(SAMPLE_PHISH);
                analyze(SAMPLE_PHISH);
              }}
              style={s.ghost}
            >
              <Icon ios="wand.and.stars" material="science" size={16} color={color.accentSoft} />
              <Text style={s.ghostText}>Try a sample</Text>
            </Tap>
            <Tap onPress={() => setHelp((v) => !v)} style={s.ghost} accessibilityRole="button" accessibilityState={{ expanded: help }}>
              <Icon ios="questionmark.circle" material="help" size={16} color={color.accentSoft} />
              <Text style={s.ghostText}>Where?</Text>
            </Tap>
          </View>

          {help && (
            <View style={[s.card, { marginTop: 12 }]}>
              {HEADER_HELP.map((h, i) => (
                <View key={h.client} style={[{ paddingVertical: 8 }, i > 0 && s.divider]}>
                  <Text style={s.helpClient}>{h.client}</Text>
                  <Text style={s.small}>{h.steps}</Text>
                </View>
              ))}
            </View>
          )}

          <TextInput
            value={raw}
            onChangeText={(t) => {
              setRaw(t);
              setError(null);
            }}
            multiline
            textAlignVertical="top"
            placeholder={"Return-Path: <...>\nReceived: from ...\nAuthentication-Results: ...\nFrom: ...\nSubject: ..."}
            placeholderTextColor={color.inkDim}
            autoCapitalize="none"
            autoCorrect={false}
            style={s.textarea}
            accessibilityLabel="Raw email source"
          />
          {error && <Text style={s.error}>{error}</Text>}
          <PrimaryButton label="Analyze message" busy={busy} onPress={() => analyze()} style={{ marginTop: 14 }} />

          {result && (
            <Reveal key={`${result.verdict}|${result.parsed.subject}`}>
              <Verdict v={result} />
            </Reveal>
          )}
          {!result && (
            <ScrollWords
              scrollY={scrollY}
              style={{ marginTop: 44 }}
              accent={["sent", "passed", "point"]}
              text="Your mail app hides the parts that matter. We read who really sent it, whether it passed SPF, DKIM and DMARC, and where its links really point."
            />
          )}
        </Animated.ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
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
    <View style={{ marginTop: 28 }}>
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
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", padding: 20, paddingTop: 0, paddingBottom: 48 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
  ghost: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 13, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.35)", backgroundColor: "rgba(212,255,63,0.07)" },
  ghostWide: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, marginTop: 22, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.4)", backgroundColor: "rgba(212,255,63,0.08)" },
  ghostText: { ...font.bodySemi, fontSize: 14, color: color.accentSoft },
  textarea: { minHeight: 190, maxHeight: 320, marginTop: 16, padding: 14, borderRadius: radius.card, backgroundColor: "rgba(0,0,0,0.45)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong, color: color.ink, ...font.mono, fontSize: 12.5, lineHeight: 18 },
  error: { ...font.body, color: color.fail, fontSize: 13, marginTop: 10 },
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
