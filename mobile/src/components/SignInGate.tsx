import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { router } from "expo-router";
import { ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { alpha, color, font, type } from "../lib/theme";
import { Icon } from "./Icon";
import { StageHero } from "./Stage";
import { PrimaryButton, Tap } from "./ui";

const PERKS: { ios: SFSymbol; material: AndroidSymbol; text: string }[] = [
  { ios: "infinity", material: "all_inclusive", text: "Unlimited domain scans" },
  { ios: "square.split.2x1", material: "compare", text: "Compare domains side by side" },
  { ios: "doc.text.magnifyingglass", material: "find_in_page", text: "Check suspicious emails" },
  { ios: "bell.badge", material: "notifications_active", text: "Alerts when a domain’s setup changes" },
  { ios: "icloud", material: "cloud", text: "History on every device" },
];

/**
 * Shown in place of a signed-in feature; unlocks by itself once the user signs in.
 * The screen's own stage photograph sits behind the top half, the giant word over it.
 */
export function SignInGate({ title, body, onDismiss, image, word }: { title: string; body: string; onDismiss?: () => void; image: ImageSourcePropType; word: string }) {
  return (
    <ScrollView contentContainerStyle={s.scroll}>
      <StageHero image={image} word={word} eyebrow="Free with an account" bleed={24} />
      <View style={s.wrap}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.body}>{body}</Text>
        <View style={s.perks}>
          {PERKS.map((p) => (
            <View key={p.text} style={s.perk}>
              <View style={s.perkIcon}>
                <Icon ios={p.ios} material={p.material} size={15} color={color.accent} />
              </View>
              <Text style={s.perkText}>{p.text}</Text>
            </View>
          ))}
        </View>
        <PrimaryButton label="Sign in or create account" onPress={() => router.push("/account")} style={{ alignSelf: "stretch", marginTop: 26 }} />
        {onDismiss && (
          <Tap onPress={onDismiss} style={s.later} accessibilityRole="button">
            <Text style={s.laterText}>Not now</Text>
          </Tap>
        )}
        <Text style={s.free}>Free. Scanning is public DNS only; we never touch your mailbox.</Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flexGrow: 1, width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 24, paddingBottom: 32 },
  wrap: { width: "100%", maxWidth: 440 },
  title: { ...font.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.7, color: color.ink },
  body: { ...type.small, marginTop: 8 },
  perkIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: alpha(color.accent, 0.1) },
  perks: { alignSelf: "stretch", marginTop: 20, gap: 10 },
  perk: { flexDirection: "row", alignItems: "center", gap: 12 },
  perkText: { ...font.body, fontSize: 15, color: color.inkMuted },
  later: { alignSelf: "center", marginTop: 12, paddingVertical: 10, paddingHorizontal: 20 },
  laterText: { ...font.bodySemi, fontSize: 15, color: color.inkDim },
  free: { ...type.caption, textAlign: "center", marginTop: 14 },
});
