import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollWords, STAGE, StageHero } from "../../../components/Stage";
import { Icon } from "../../../components/Icon";
import { SignInGate } from "../../../components/SignInGate";
import { PrimaryButton, Tap } from "../../../components/ui";
import { useAccount } from "../../../lib/account";
import { api, ApiError } from "../../../lib/api";
import { HEADER_HELP, SAMPLE_PHISH } from "../../../lib/samples";
import { color, font, isWeb, radius, type } from "../../../lib/theme";
import { openVerdict } from "../../../lib/verdict";

const MAX_BYTES = 256 * 1024;

export default function MessageCheck() {
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const { user } = useAccount();
  const [scrollY] = useState(() => new Animated.Value(0));

  const analyze = async (text = raw) => {
    if (!text.trim()) return setError("Paste the full message source, including headers.");
    if (text.length > MAX_BYTES) return setError("That message is too large (max 256 KB).");
    setError(null);
    setBusy(true);
    try {
      openVerdict(await api.analyzeEmail(text));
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

          <ScrollWords
              scrollY={scrollY}
              style={{ marginTop: 44 }}
              accent={["sent", "passed", "point"]}
              text="Your mail app hides the parts that matter. We read who really sent it, whether it passed SPF, DKIM and DMARC, and where its links really point."
            />
        </Animated.ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", padding: 20, paddingTop: 0, paddingBottom: 48 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
  ghost: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 13, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.35)", backgroundColor: "rgba(212,255,63,0.07)" },
  ghostText: { ...font.bodySemi, fontSize: 14, color: color.accentSoft },
  textarea: { minHeight: 190, maxHeight: 320, marginTop: 16, padding: 14, borderRadius: radius.card, backgroundColor: "rgba(0,0,0,0.45)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong, color: color.ink, ...font.mono, fontSize: 12.5, lineHeight: 18 },
  error: { ...font.body, color: color.fail, fontSize: 13, marginTop: 10 },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  helpClient: { ...font.bodySemi, fontSize: 12.5, color: color.inkDim, marginBottom: 2 },
  small: { ...type.small },
});
