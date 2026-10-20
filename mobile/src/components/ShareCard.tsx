import * as Sharing from "expo-sharing";
import { forwardRef, useCallback, useRef } from "react";
import { Image, Share, StyleSheet, Text, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { forgeryOutcome, pointsToGain, postureLabel, shareSummary } from "../lib/checks";
import { color, font, gradeColor, gradient, isWeb, radius } from "../lib/theme";
import type { ScanReport } from "../lib/types";

const SHIELD = require("../../assets/plates/hero-shield.png");
const LIGHT = { pass: "212,255,63", warn: "251,191,36", fail: "248,113,113" } as const;
const TONE = { pass: color.pass, warn: color.warn, fail: color.fail } as const;

/** A 4:5 report card (the Wallet / Fitness share pattern), rendered off-screen and captured to PNG. */
export const ShareCard = forwardRef<View, { report: ScanReport }>(function ShareCard({ report }, ref) {
  const o = report.overall;
  const out = forgeryOutcome(report);
  const gaps = pointsToGain(report).length;
  return (
    // collapsable={false} keeps Android from flattening the view before view-shot captures it; web would
    // print it as an HTML attribute (React warns), so leave it out there
    <View ref={ref} collapsable={isWeb ? undefined : false} style={s.card}>
      <View pointerEvents="none" style={[s.glow, gradient(`radial-gradient(circle 190px at 50% 50%, rgba(${LIGHT[out.tone]},0.38) 0%, rgba(${LIGHT[out.tone]},0.10) 55%, rgba(${LIGHT[out.tone]},0) 100%)`)]} />
      <Text style={s.brand}>MailGuard</Text>
      <Image source={SHIELD} style={s.shield} resizeMode="contain" />
      <Text style={s.domain} numberOfLines={1}>
        {report.domain}
      </Text>
      <Text style={s.score}>{o.overall_score}</Text>
      <Text style={s.of}>OUT OF 100</Text>
      <View style={s.pill}>
        <View style={[s.dot, { backgroundColor: gradeColor(o.grade) }]} />
        <Text style={s.pillText}>
          Grade {o.grade} · {postureLabel(o.grade).label}
        </Text>
      </View>
      <Text style={[s.outcome, { color: TONE[out.tone] }]}>If someone forges an email as {report.domain}: {/^Gmail/.test(out.result) ? out.result : out.result.charAt(0).toLowerCase() + out.result.slice(1)}.</Text>
      <Text style={s.foot}>
        {gaps ? `${gaps} gap${gaps === 1 ? "" : "s"} left to close · ` : ""}Public DNS only
      </Text>
    </View>
  );
});

/** Share the rendered card where the platform can take an image; the text summary everywhere else. */
export function useShareReport(report: ScanReport | null) {
  const cardRef = useRef<View>(null);
  const share = useCallback(async () => {
    if (!report) return;
    const text = shareSummary(report);
    try {
      if (!isWeb && cardRef.current && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(cardRef, { format: "png", width: 1080, height: 1350, result: "tmpfile" });
        await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: `MailGuard report for ${report.domain}` });
        return;
      }
    } catch {
      /* fall through to the text summary */
    }
    Share.share({ message: text, title: `MailGuard report for ${report.domain}` }).catch(() => {});
  }, [report]);
  return { cardRef, share };
}

/** Mount off-screen; captureRef needs a laid-out view, not an unmounted one. */
export function OffscreenShareCard({ report, cardRef }: { report: ScanReport; cardRef: React.RefObject<View | null> }) {
  return (
    <View pointerEvents="none" style={s.offscreen} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ShareCard ref={cardRef} report={report} />
    </View>
  );
}

const s = StyleSheet.create({
  offscreen: { position: "absolute", left: -10000, top: 0 },
  card: { width: 360, height: 450, alignItems: "center", paddingTop: 22, paddingHorizontal: 26, backgroundColor: color.void, overflow: "hidden" },
  glow: { position: "absolute", width: 420, height: 420, top: -40, left: -30 },
  brand: { ...font.bodySemi, fontSize: 13, letterSpacing: 1.6, color: color.inkDim, textTransform: "uppercase" },
  shield: { width: 150, height: 150, marginTop: 6 },
  domain: { ...font.bodySemi, fontSize: 18, color: color.ink, marginTop: 2 },
  score: { ...font.display, fontSize: 84, lineHeight: 90, letterSpacing: -3, color: color.ink, fontVariant: ["tabular-nums"] },
  of: { ...font.bodySemi, fontSize: 10.5, letterSpacing: 1.4, color: color.inkDim },
  pill: { flexDirection: "row", alignItems: "center", gap: 8, height: 26, paddingHorizontal: 12, marginTop: 12, borderRadius: radius.pill, backgroundColor: color.surfaceHigh },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { ...font.bodyMedium, fontSize: 12.5, color: color.ink },
  outcome: { ...font.bodyMedium, fontSize: 14, lineHeight: 19, textAlign: "center", marginTop: 16 },
  foot: { ...font.body, fontSize: 11.5, color: color.inkDim, position: "absolute", bottom: 16 },
});
