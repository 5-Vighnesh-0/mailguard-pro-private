import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { router } from "expo-router";
import { Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { color, font, gradient, type } from "../lib/theme";
import { Icon } from "./Icon";
import { BOTTOM_SCRIM, PhotoPlane, type Photo } from "./PhotoHeader";
import { PrimaryButton, Tap } from "./ui";

const SHIELD = require("../../assets/plates/hero-shield.png");

const PERKS: { ios: SFSymbol; material: AndroidSymbol; text: string }[] = [
  { ios: "infinity", material: "all_inclusive", text: "Unlimited domain scans" },
  { ios: "square.split.2x1", material: "compare", text: "Compare domains side by side" },
  { ios: "envelope.badge.shield.half.filled", material: "mark_email_unread", text: "Check suspicious emails" },
  { ios: "bell.badge", material: "notifications_active", text: "Alerts when a domain’s setup changes" },
  { ios: "icloud", material: "cloud", text: "History on every device" },
];

/** Shown in place of a signed-in feature; unlocks by itself once the user signs in. */
export function SignInGate({ title, body, onDismiss, photo }: { title: string; body: string; onDismiss?: () => void; photo?: Photo }) {
  const { width } = useWindowDimensions();
  return (
    <View style={{ flex: 1 }}>
      {/* the screen's photograph (as on its signed-in page), fading out behind the copy */}
      {photo && (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height: 300 }}>
          <PhotoPlane photo={photo} width={width} height={300} opacity={0.7} />
          <View style={[StyleSheet.absoluteFill, gradient(BOTTOM_SCRIM)]} />
        </View>
      )}
    <View style={s.wrap}>
      <View pointerEvents="none" style={[s.glow, gradient("radial-gradient(circle 180px at 50% 50%, rgba(47,107,255,0.30) 0%, rgba(47,107,255,0.08) 55%, rgba(47,107,255,0) 100%)")]} />
      <Image source={SHIELD} style={s.shield} resizeMode="contain" accessible={false} />
      <Text style={s.title}>{title}</Text>
      <Text style={s.body}>{body}</Text>
      <View style={s.perks}>
        {PERKS.map((p) => (
          <View key={p.text} style={s.perk}>
            <Icon ios={p.ios} material={p.material} size={17} color={color.accentSoft} />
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
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, width: "100%", maxWidth: 440, alignSelf: "center", alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingVertical: 32 },
  glow: { position: "absolute", width: 420, height: 420, top: -40, left: "50%", marginLeft: -210 },
  shield: { width: 104, height: 104 },
  title: { ...font.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, color: "#fff", textAlign: "center", marginTop: 10 },
  body: { ...type.small, textAlign: "center", marginTop: 8 },
  perks: { alignSelf: "stretch", marginTop: 22, gap: 12, paddingHorizontal: 6 },
  perk: { flexDirection: "row", alignItems: "center", gap: 12 },
  perkText: { ...font.body, fontSize: 15, color: color.inkMuted },
  later: { marginTop: 12, paddingVertical: 10, paddingHorizontal: 20 },
  laterText: { ...font.bodySemi, fontSize: 15, color: color.inkDim },
  free: { ...type.caption, textAlign: "center", marginTop: 14 },
});
