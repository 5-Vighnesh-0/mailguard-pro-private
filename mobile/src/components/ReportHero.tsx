import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GAP_COPY, forgeryOutcome, pointsToGain, postureLabel } from "../lib/checks";
import { openLearn } from "../lib/nav";
import { color, font, gradeColor, gradient, isWeb, radius } from "../lib/theme";
import type { ScanReport } from "../lib/types";
import { DomainLogo } from "./DomainLogo";
import { HelpTip } from "./HelpTip";
import { Icon } from "./Icon";
import { ShieldImpact, impactKind } from "./ShieldImpact";
import { PrimaryButton, Tap } from "./ui";

// The hero light follows the forgery outcome: blue when fakes are blocked, amber when they land in spam, red when they reach inboxes
const LIGHT = { pass: "212,255,63", warn: "251,191,36", fail: "248,113,113" } as const;

// Measured from the approved comp (624px wide = 390pt): 1 comp px = 0.625pt.
const OUTCOME = {
  pass: { fg: color.pass, bg: "rgba(74,222,128,0.12)", border: "rgba(74,222,128,0.28)", ios: "checkmark.circle", material: "check_circle" },
  warn: { fg: color.warn, bg: "rgba(251,191,36,0.10)", border: "rgba(251,191,36,0.28)", ios: "exclamationmark.circle", material: "error" },
  fail: { fg: color.fail, bg: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.30)", ios: "xmark.circle", material: "cancel" },
} as const;

/** Top bar from the comp: round back button, domain pill with live dot, round share button. */
/** Scroll distance at which the hero's score has left the screen and moves into the bar. */
const HERO_OUT = 300;

export function ReportNav({ domain, onShare, scrollY, score, grade }: { domain: string; onShare?: () => void; scrollY?: Animated.Value; score?: number; grade?: string }) {
  const insets = useSafeAreaInsets();
  // Once the big score scrolls off, the bar carries it: the live dot hands over to "71 · C"
  const compact = scrollY ? scrollY.interpolate({ inputRange: [HERO_OUT - 60, HERO_OUT], outputRange: [0, 1], extrapolate: "clamp" }) : null;
  const edge = scrollY ? scrollY.interpolate({ inputRange: [0, 24], outputRange: [0, 1], extrapolate: "clamp" }) : 1;
  return (
    <View style={[s.navBar, { paddingTop: insets.top + 9, borderBottomColor: "transparent" }]}>
      <Animated.View pointerEvents="none" style={[s.navEdge, { opacity: edge }]} />
    <View style={s.nav}>
      <Tap onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={s.round} accessibilityRole="button" accessibilityLabel="Back">
        <Icon ios="chevron.left" material="arrow_back_ios_new" size={17} color={color.ink} />
      </Tap>
      <View style={s.domainPill}>
        <DomainLogo domain={domain} size={20} />
        <Text style={s.domainText} numberOfLines={1}>
          {domain}
        </Text>
        {compact && score != null && grade ? (
          <View style={s.navScoreSlot}>
            <Animated.View style={[s.liveDot, { opacity: compact.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]} />
            <Animated.View
              style={[s.navScore, { opacity: compact, transform: [{ translateY: compact.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Text style={s.navScoreText}>{score}</Text>
              <View style={[s.navGradeDot, { backgroundColor: gradeColor(grade) }]} />
              <Text style={[s.navScoreText, { color: gradeColor(grade) }]}>{grade}</Text>
            </Animated.View>
          </View>
        ) : (
          <View style={s.liveDot} />
        )}
      </View>
      <Tap
        onPress={onShare ?? (() => Share.share({ message: `MailGuard report for ${domain}` }).catch(() => {}))}
        style={s.round}
        accessibilityRole="button"
        accessibilityLabel="Share report"
      >
        <Icon ios="square.and.arrow.up" material="ios_share" size={16} color={color.ink} />
      </Tap>
    </View>
    </View>
  );
}

/** The approved comp's first viewport: shield, score, verdict, the forged-email story, the gaps. */
export function ReportHero({ report, onFix, scrollY }: { report: ScanReport; onFix: () => void; scrollY?: Animated.Value }) {
  const o = report.overall;
  const posture = postureLabel(o.grade);
  const outcome = forgeryOutcome(report);
  const gains = pointsToGain(report);
  const total = Math.round(gains.reduce((n, g) => n + g.gain, 0));
  const tone = OUTCOME[outcome.tone];
  // A shield that holds shines green; otherwise the light follows the forgery outcome
  const light = impactKind(o.grade) === "deflect" ? "74,222,128" : LIGHT[outcome.tone];

  // Signature motion: the shield rises into place and then floats; the score counts up.
  const [lift] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) {
        lift.setValue(1);
        setShown(o.overall_score);
        return;
      }
      Animated.timing(lift, { toValue: 1, duration: 900, easing: Easing.out(Easing.exp), useNativeDriver: !isWeb }).start();
      const start = Date.now();
      const tick = () => {
        if (cancelled) return;
        const t = Math.min(1, (Date.now() - start) / 900);
        setShown(Math.round(o.overall_score * (1 - Math.pow(1 - t, 3))));
        if (t < 1) requestAnimationFrame(tick);
        // The score lands with one firm tap: the reveal is felt, not just seen
        else if (!isWeb) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      };
      requestAnimationFrame(tick);
    });
    return () => {
      cancelled = true;
    };
  }, [lift, o.overall_score]);

  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: !isWeb }),
        Animated.timing(float, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: !isWeb }),
      ]),
    );
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => !reduce && loop.start());
    return () => loop.stop();
  }, [float]);

  // Starts as the scanning screen left it (dimmed plate, same spot) and lights up in place
  const shieldStyle = {
    opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
    transform: [
      { translateY: Animated.add(lift.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }), float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] })) },
      { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  };

  const gapsWord = gains.length === 1 ? "gap" : "gaps";

  return (
    <View>
      {/* Hero: 3D shield plate over its own light (comp box 344x322 at y92) */}
      <Animated.View
        style={[
          s.stage,
          scrollY && {
            // Depth: the plate drifts at 40% of scroll speed and dims as the page moves over it
            opacity: scrollY.interpolate({ inputRange: [0, 220], outputRange: [1, 0.15], extrapolate: "clamp" }),
            transform: [
              { translateY: scrollY.interpolate({ inputRange: [-100, 0, 300], outputRange: [0, 0, 120], extrapolate: "clamp" }) },
              { scale: scrollY.interpolate({ inputRange: [-120, 0, 300], outputRange: [1.12, 1, 0.9], extrapolate: "clamp" }) },
            ],
          },
        ]}
      >
        {/* The light overflows the stage so it fades out in every direction (no clipped edge) */}
        <View pointerEvents="none" style={[s.glow, gradient(`radial-gradient(circle 170px at 50% 50%, rgba(${light},0.34) 0%, rgba(${light},0.10) 55%, rgba(${light},0) 100%)`)]} />
        <View pointerEvents="none" style={[s.halo, { borderColor: `rgba(${light},0.16)` }]} />
        <ShieldImpact grade={o.grade} style={shieldStyle} />
      </Animated.View>

      <Text style={s.score} accessibilityLabel={`Score ${o.overall_score} out of 100`}>
        {shown}
      </Text>
      <View style={s.tipRow}>
        <Text style={s.scoreOf}>SCORE OUT OF 100</Text>
        <HelpTip topic="score" />
      </View>

      <View style={s.tipRow}>
        <View style={s.gradePill}>
          <View style={[s.gradeDot, { backgroundColor: gradeColor(o.grade) }]} />
          <Text style={s.gradeText}>
            Grade <Text style={{ color: gradeColor(o.grade), ...font.bodySemi }}>{o.grade}</Text> · {posture.label}
          </Text>
        </View>
        <HelpTip topic="grade" />
      </View>

      <Text style={s.verdict}>
        {outcome.verdict.split(report.domain).flatMap((part, i, arr) =>
          i < arr.length - 1
            ? [
                part,
                <Text key={i} style={s.verdictBold}>
                  {report.domain}
                </Text>,
              ]
            : [part],
        )}
        {gains.length > 0 && (
          <>
            {" "}
            <Text style={s.verdictAccent}>
              {gains.length} {gapsWord}
            </Text>{" "}
            {gains.length === 1 ? "is" : "are"} still open.
          </>
        )}
      </Text>

      {/* The forged-email story (comp region attack-card) */}
      <View style={s.card}>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { flex: 1 }]}>If someone pretends to be you</Text>
          <HelpTip topic="forgery" />
        </View>
        <View style={s.mail}>
          <View style={s.mailHead}>
            <Text style={s.mailLabel}>A forged email</Text>
            <Text style={s.mailMeta}>Example</Text>
          </View>
          <Text style={s.mailLine} numberOfLines={1}>
            <Text style={s.mailKey}>From: </Text>
            <Text style={s.mailAddr}>billing@{report.domain}</Text>
          </Text>
          <Text style={[s.mailLine, { marginTop: 6 }]} numberOfLines={1}>
            <Text style={s.mailKey}>Subject: </Text>
            <Text style={s.mailSubject}>Invoice overdue, pay today</Text>
          </Text>
        </View>
        <View style={[s.result, { backgroundColor: tone.bg, borderColor: tone.border }]} accessibilityRole="text" accessibilityLabel={`${outcome.result}, ${outcome.detail}`}>
          <Icon ios={tone.ios as SFSymbol} material={tone.material as AndroidSymbol} size={18} color={tone.fg} />
          {/* Outcome and its DMARC evidence wrap as whole phrases, never mid-word or truncated */}
          <View style={s.resultCopy}>
            <Text style={[s.resultText, { color: tone.fg }]}>{outcome.result}</Text>
            <Text style={[s.resultDetail, { color: tone.fg }]}>{outcome.detail}</Text>
          </View>
        </View>
      </View>

      {/* Close the gaps (comp regions gaps-heading, gaps-badge, gap rows) */}
      {gains.length > 0 ? (
        <>
          <View style={s.gapsHead}>
            <View style={s.tipRow}>
              <Text style={s.gapsTitle}>Close the gaps</Text>
              <HelpTip topic="gaps" />
            </View>
            <View style={s.badge}>
              <Text style={s.badgeText}>+{total} pts</Text>
            </View>
          </View>
          <View style={s.list}>
            {gains.map((g, i) => {
              const copy = GAP_COPY[g.key];
              return (
                <Tap key={g.key} onPress={() => openLearn(g.key)} style={[s.row, i > 0 && s.rowDivider]} accessibilityRole="button" accessibilityLabel={`${copy.title}, ${copy.protocol}, plus ${g.gain} points`}>
                  <View style={s.iconTile}>
                    <Icon ios={copy.ios as SFSymbol} material={copy.material as AndroidSymbol} size={19} color={color.accentSoft} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle} numberOfLines={1}>
                      {copy.title}
                    </Text>
                    <Text style={s.rowProto}>{g.partly ? `${copy.protocol} · partly set up` : copy.protocol}</Text>
                  </View>
                  <Text style={s.rowPts}>+{g.gain}</Text>
                  <Icon ios="chevron.right" material="chevron_right" size={14} color={color.inkDim} />
                </Tap>
              );
            })}
          </View>
          <PrimaryButton label={`Fix ${gains.length} ${gapsWord}`} onPress={onFix} style={{ marginTop: 18 }} />
        </>
      ) : (
        <View style={[s.card, { alignItems: "center", paddingVertical: 22 }]}>
          <Icon ios="checkmark.seal.fill" material="verified" size={26} color={color.pass} />
          <Text style={[s.cardTitle, { marginTop: 8 }]}>Every scored layer is maxed out</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  navBar: { paddingBottom: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line, backgroundColor: color.void },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, width: "100%", maxWidth: 620, alignSelf: "center" },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  tipRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 6 },
  domainPill: { flexDirection: "row", alignItems: "center", gap: 7, height: 38, flexShrink: 1, maxWidth: 260, marginHorizontal: 10, paddingLeft: 7, paddingRight: 14, borderRadius: radius.pill, backgroundColor: color.surfaceHigh },
  domainText: { ...font.bodySemi, fontSize: 16.5, color: color.ink, letterSpacing: -0.2, flexShrink: 1 },
  navEdge: { position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: color.lineStrong },
  navScoreSlot: { width: 58, height: 20, justifyContent: "center", alignItems: "flex-end" },
  navScore: { position: "absolute", right: 0, flexDirection: "row", alignItems: "center", gap: 5, paddingLeft: 8, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.lineStrong },
  navScoreText: { ...font.bodySemi, fontSize: 14, color: color.ink, fontVariant: ["tabular-nums"] },
  navGradeDot: { width: 5, height: 5, borderRadius: 3 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.pass },

  stage: { height: 192, marginTop: 0, alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", width: 360, height: 360, top: (192 - 360) / 2, left: "50%", marginLeft: -180 },
  halo: { position: "absolute", width: 150, height: 150, borderRadius: 75, borderWidth: 1, borderColor: "rgba(227,255,128,0.14)" },
  score: { ...font.display, fontSize: 96, lineHeight: 100, letterSpacing: -3.5, color: color.ink, textAlign: "center", fontVariant: ["tabular-nums"], marginTop: -6 },
  scoreOf: { ...font.bodySemi, fontSize: 11.5, letterSpacing: 1.4, color: color.inkDim, textAlign: "center" },
  gradePill: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 9, minHeight: 32, paddingHorizontal: 14, marginTop: 8, borderRadius: radius.pill, backgroundColor: color.surfaceHigh },
  gradeDot: { width: 8, height: 8, borderRadius: 4 },
  gradeText: { ...font.bodyMedium, fontSize: 14, color: color.ink },
  verdict: { ...font.body, fontSize: 15.5, lineHeight: 21, color: color.inkMuted, textAlign: "center", marginTop: 20, paddingHorizontal: 4 },
  verdictBold: { ...font.bodySemi, color: color.ink },
  verdictAccent: { ...font.bodySemi, color: color.accentSoft },

  card: { marginTop: 22, padding: 16, borderRadius: 18, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  cardTitle: { ...font.bodySemi, fontSize: 17.5, color: color.ink, letterSpacing: -0.2 },
  mail: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: "#000000", borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  mailHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  mailLabel: { ...font.bodyMedium, fontSize: 13, color: color.ink },
  mailMeta: { ...font.body, fontSize: 13, color: color.inkDim },
  mailLine: { fontSize: 13.5 },
  mailKey: { ...font.body, color: color.inkDim },
  mailAddr: { ...font.mono, color: color.ink },
  mailSubject: { ...font.body, color: color.inkDim },
  result: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36, paddingVertical: 8, marginTop: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1 },
  resultCopy: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8, rowGap: 2 },
  resultText: { ...font.bodyMedium, fontSize: 14 },
  resultDetail: { ...font.mono, fontSize: 12, opacity: 0.85 },

  gapsHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20, marginBottom: 9 },
  gapsTitle: { ...font.bodySemi, fontSize: 18, color: color.ink, letterSpacing: -0.4 },
  badge: { height: 22, paddingHorizontal: 10, justifyContent: "center", borderRadius: radius.pill, borderWidth: 1, borderColor: "rgba(212,255,63,0.6)", backgroundColor: "rgba(212,255,63,0.14)" },
  badgeText: { ...font.bodySemi, fontSize: 13, color: color.accentSoft, fontVariant: ["tabular-nums"] },
  list: { borderRadius: 18, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingHorizontal: 14, paddingVertical: 11 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  iconTile: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(212,255,63,0.14)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(212,255,63,0.4)" },
  rowTitle: { ...font.bodyMedium, fontSize: 15.5, color: color.ink },
  rowProto: { ...font.bodyMedium, fontSize: 12, color: color.inkDim, marginTop: 2 },
  rowPts: { ...font.bodySemi, fontSize: 15, color: color.accentSoft, fontVariant: ["tabular-nums"] },
});
