import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { useRef, useState, type ReactNode } from "react";
import { Animated, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DURATION, EASE_OUT, useReduceMotion } from "../lib/motion";
import { finishWalkthrough } from "../lib/onboarding";
import { alpha, color, font, gradient, isWeb, radius, type } from "../lib/theme";
import { GradeChip } from "./GradeChip";
import { Icon } from "./Icon";
import { PHOTO, PhotoPlane, type Photo } from "./PhotoHeader";
import { PrimaryButton, Tap } from "./ui";

type Slide = { photo: Photo; focus: number; kicker: string; title: string; body: string; demo: ReactNode };

const Row = ({ ios, material, text, tone }: { ios: SFSymbol; material: AndroidSymbol; text: string; tone: string }) => (
  <View style={s.demoRow}>
    <Icon ios={ios} material={material} size={16} color={tone} />
    <Text style={s.demoText}>{text}</Text>
  </View>
);

// A function so the demos are built after the stylesheet below exists
const getSlides = (): Slide[] => [
  {
    photo: PHOTO.passportClosed,
    focus: 0.35,
    kicker: "What MailGuard does",
    title: "Can someone send email pretending to be you?",
    body: "MailGuard reads the public settings that stop fake email from your domain, and tells you in plain words what is missing.",
    demo: (
      <View style={s.chips}>
        {["SPF", "DKIM", "DMARC", "MX", "Blocklists"].map((c) => (
          <Text key={c} style={s.chip}>
            {c}
          </Text>
        ))}
      </View>
    ),
  },
  {
    photo: PHOTO.message,
    focus: 0.4,
    kicker: "How to scan",
    title: "Type a domain, tap Analyze.",
    body: "Use the part after the @ in a work email, like yourcompany.com. A scan takes a few seconds and you can watch each check run.",
    demo: (
      <View style={s.capsule} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon ios="globe" material="language" size={16} color={color.accentSoft} />
        <Text style={s.capsuleText}>yourcompany.com</Text>
        <View style={s.capsuleBtn}>
          <Text style={s.capsuleBtnText}>Analyze</Text>
        </View>
      </View>
    ),
  },
  {
    photo: PHOTO.passportStamped,
    focus: 0.62,
    kicker: "How to read results",
    title: "A score, a grade, and the exact fix.",
    body: "Green passes, amber needs work, red is missing. Tap any (i) for a short explanation, and copy the records to publish.",
    demo: (
      <View style={s.result}>
        <View style={{ alignItems: "center" }}>
          <Text style={s.resultScore}>72</Text>
          <Text style={s.resultOf}>of 100</Text>
        </View>
        <GradeChip grade="C" size={34} />
        <View style={{ flex: 1, gap: 6 }}>
          <Row ios="checkmark.circle.fill" material="check_circle" text="SPF passes" tone={color.pass} />
          <Row ios="exclamationmark.circle.fill" material="error" text="DMARC too weak" tone={color.warn} />
          <Row ios="xmark.circle.fill" material="cancel" text="DKIM missing" tone={color.fail} />
        </View>
      </View>
    ),
  },
  {
    photo: PHOTO.monitor,
    focus: 0.55,
    kicker: "Your privacy",
    title: "Public DNS only. Never your inbox.",
    body: "We read the same public records every mail server sees. No mailbox access, no passwords, nothing installed on your domain.",
    demo: (
      <View style={{ gap: 8 }}>
        <Row ios="lock.fill" material="lock" text="No access to your email" tone={color.accentSoft} />
        <Row ios="eye.slash.fill" material="visibility_off" text="Pasted messages are not stored" tone={color.accentSoft} />
        <Row ios="person.crop.circle" material="account_circle" text="An account is optional" tone={color.accentSoft} />
      </View>
    ),
  },
];

/** First-launch walkthrough: four swipeable screens, skippable, shown once. */
export function Walkthrough() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [x] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  const [page, setPage] = useState(0);
  const pager = useRef<ScrollView>(null);
  const [SLIDES] = useState(getSlides);
  const W = width;
  const photoH = Math.round(Math.min(height * 0.44, 420));
  const last = page === SLIDES.length - 1;

  const close = () =>
    Animated.timing(fade, { toValue: 0, duration: reduce ? 0 : DURATION.state, easing: EASE_OUT, useNativeDriver: !isWeb }).start(() => finishWalkthrough());
  const next = () => (last ? close() : pager.current?.scrollTo({ x: (page + 1) * W, animated: !reduce }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.screen, { opacity: fade }]} accessibilityViewIsModal>
      {/* one photograph per slide, sliding a little slower than the copy */}
      {SLIDES.map((sl, k) => (
        <Animated.View
          key={sl.kicker}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: W,
            height: photoH + insets.top,
            opacity: x.interpolate({ inputRange: [(k - 0.8) * W, k * W, (k + 0.8) * W], outputRange: [0, 1, 0], extrapolate: "clamp" }),
            transform: reduce ? [] : [{ translateX: x.interpolate({ inputRange: [(k - 1) * W, k * W, (k + 1) * W], outputRange: [W * 0.25, 0, -W * 0.25], extrapolate: "clamp" }) }],
          }}
        >
          <PhotoPlane photo={sl.photo} width={W} height={photoH + insets.top} focus={sl.focus} opacity={0.9} />
        </Animated.View>
      ))}
      <View pointerEvents="none" style={[s.scrim, { height: photoH + insets.top }, gradient("linear-gradient(180deg, rgba(11,22,40,0.7) 0%, rgba(11,22,40,0.05) 24%, rgba(11,22,40,0.8) 52%, #0B1628 76%)")]} />

      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <View style={s.brand}>
          <View style={s.mark}>
            <Icon ios="checkmark.shield.fill" material="verified_user" size={15} color={color.accentInk} />
          </View>
          <Text style={s.brandText}>MailGuard</Text>
        </View>
        {last ? (
          <View style={{ height: 44 }} />
        ) : (
          <Tap onPress={close} style={s.skip} accessibilityRole="button" accessibilityLabel="Skip the introduction">
            <Text style={s.skipText}>Skip</Text>
          </Tap>
        )}
      </View>

      <Animated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
          useNativeDriver: !isWeb,
          listener: (e: { nativeEvent: { contentOffset: { x: number } } }) => setPage(Math.max(0, Math.min(SLIDES.length - 1, Math.round(e.nativeEvent.contentOffset.x / W)))),
        })}
      >
        {SLIDES.map((sl, k) => (
          // Each slide scrolls on its own, so a small phone or large text never clips the copy
          <ScrollView key={sl.kicker} style={{ width: W }} showsVerticalScrollIndicator={false} accessibilityElementsHidden={page !== k} importantForAccessibility={page === k ? "auto" : "no-hide-descendants"}>
            <View style={[s.copy, { paddingTop: insets.top + Math.round(photoH * 0.62) }]}>
              <Text style={s.kicker}>{sl.kicker}</Text>
              <Text style={s.title} accessibilityRole="header">
                {sl.title}
              </Text>
              <Text style={s.body}>{sl.body}</Text>
              <View style={s.demo}>{sl.demo}</View>
            </View>
          </ScrollView>
        ))}
      </Animated.ScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + 16 }]}>
        <View style={s.dots} accessibilityRole="adjustable" accessibilityLabel={`Step ${page + 1} of ${SLIDES.length}`}>
          {SLIDES.map((sl, k) => (
            <Animated.View
              key={sl.kicker}
              style={[
                s.dot,
                {
                  opacity: x.interpolate({ inputRange: [(k - 1) * W, k * W, (k + 1) * W], outputRange: [0.35, 1, 0.35], extrapolate: "clamp" }),
                  transform: [{ scaleX: x.interpolate({ inputRange: [(k - 1) * W, k * W, (k + 1) * W], outputRange: [1, 3, 1], extrapolate: "clamp" }) }],
                },
              ]}
            />
          ))}
        </View>
        <PrimaryButton label={last ? "Start checking" : "Next"} onPress={next} style={{ alignSelf: "stretch" }} icon={<Icon ios="arrow.right" material="arrow_forward" size={16} color={color.accentInk} />} />
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  screen: { backgroundColor: color.void, zIndex: 100 },
  scrim: { position: "absolute", left: 0, right: 0, top: 0 },
  top: { position: "absolute", left: 0, right: 0, top: 0, zIndex: 2, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  mark: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: color.accent },
  brandText: { ...font.display, fontSize: 17, color: color.ink, letterSpacing: -0.3 },
  skip: { minHeight: 44, minWidth: 64, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: "rgba(8,18,33,0.7)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  skipText: { ...font.bodySemi, fontSize: 15, color: color.ink },
  copy: { width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 24 },
  kicker: { ...type.label, color: color.accentSoft },
  title: { ...type.title, fontSize: 28, lineHeight: 33, marginTop: 10 },
  body: { ...type.body, marginTop: 12 },
  demo: { marginTop: 20, padding: 14, borderRadius: radius.card, backgroundColor: alpha(color.surface, 0.92), borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  demoRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  demoText: { ...font.bodyMedium, fontSize: 14, color: color.ink, flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { ...font.monoBold, fontSize: 12.5, color: color.accentSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, overflow: "hidden", backgroundColor: alpha(color.accent, 0.12), borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(color.accent, 0.4) },
  capsule: { flexDirection: "row", alignItems: "center", gap: 10, height: 50, paddingLeft: 12, paddingRight: 5, borderRadius: 14, backgroundColor: color.deep, borderWidth: 1, borderColor: alpha(color.accent, 0.5) },
  capsuleText: { ...font.mono, flex: 1, fontSize: 14, color: color.ink },
  capsuleBtn: { height: 40, paddingHorizontal: 14, borderRadius: 10, justifyContent: "center", backgroundColor: color.accent },
  capsuleBtnText: { ...font.bodySemi, fontSize: 14, color: color.accentInk },
  result: { flexDirection: "row", alignItems: "center", gap: 14 },
  resultScore: { ...font.display, fontSize: 34, lineHeight: 38, color: color.ink, fontVariant: ["tabular-nums"] },
  resultOf: { ...type.caption },
  footer: { paddingHorizontal: 24, paddingTop: 10, gap: 16, width: "100%", maxWidth: 560, alignSelf: "center" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 14, height: 10, alignItems: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.accentSoft },
});
