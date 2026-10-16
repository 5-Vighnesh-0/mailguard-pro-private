import * as Clipboard from "expo-clipboard";
import { track } from "../../../../lib/usage";
import * as Haptics from "expo-haptics";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, LayoutAnimation, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Aurora } from "../../../../components/Aurora";
import { Icon } from "../../../../components/Icon";
import { FixRecords } from "../../../../components/FixRecords";
import { ReportHero, ReportNav } from "../../../../components/ReportHero";
import { BOTTOM_SCRIM, Eyebrow, PHOTO, PhotoPlane } from "../../../../components/PhotoHeader";
import { Reveal } from "../../../../components/Reveal";
import { ResultFeedback } from "../../../../components/ResultFeedback";
import { ScanShield } from "../../../../components/ScanShield";
import { SignInGate } from "../../../../components/SignInGate";
import { STAGE } from "../../../../components/Stage";
import { OffscreenShareCard, useShareReport } from "../../../../components/ShareCard";
import { WatchCard } from "../../../../components/WatchCard";
import { Card, Heading, PrimaryButton, SecondaryButton, Tap } from "../../../../components/ui";
import { useAccount } from "../../../../lib/account";
import { api, ApiError, cleanDomain } from "../../../../lib/api";
import { buildRows, SCAN_STEPS, timeAgo, type CheckRow } from "../../../../lib/checks";
import { FREE_SCANS, claimScan } from "../../../../lib/gate";
import { openLearn } from "../../../../lib/nav";
import { useReduceMotion } from "../../../../lib/motion";
import { pushRecent } from "../../../../lib/recent";
import { HelpTip } from "../../../../components/HelpTip";
import type { HelpKey } from "../../../../lib/help";
import { alpha, color, font, gradient, isWeb, radius, severityColor, toneColor, type } from "../../../../lib/theme";
import type { HistoryPoint, Recommendation, ScanReport } from "../../../../lib/types";

export default function Results() {
  useEffect(() => track("view_app:results"), []);
  const { domain } = useLocalSearchParams<{ domain: string }>();
  const [report, setReport] = useState<ScanReport | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const { cardRef, share } = useShareReport(report);
  const [fixesY, setFixesY] = useState(0);
  const [locked, setLocked] = useState(false);
  const [scrollY] = useState(() => new Animated.Value(0));
  const { user } = useAccount();
  const { width } = useWindowDimensions();
  const [arrived, setArrived] = useState(false);
  const reduce = useReduceMotion();
  const shown = useRef(false);

  const load = useCallback(
    (fresh = false) =>
      api.scan(domain, fresh).then(
        async (r) => {
          // First load: the step list ticks its last checks off before the report replaces it
          if (!shown.current) {
            setArrived(true);
            if (!reduce) await new Promise((ok) => setTimeout(ok, 750));
          }
          shown.current = true;
          setReport(r);
          claimScan(r.domain);
          if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          pushRecent({ domain: r.domain, grade: r.overall.grade, score: r.overall.overall_score, at: r.scanned_at });
          api.history(r.domain).then((h) => setHistory(h.scans)).catch(() => {});
        },
        (e) => setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."),
      ),
    [domain, reduce],
  );

  // Signed out, a new domain needs a free scan slot; signing in unlocks it right here
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (started.current === domain) return;
    let cancelled = false;
    claimScan(domain, false).then((ok) => {
      if (cancelled) return;
      if (!cleanDomain(domain)) return setError("That doesn't look like a domain. Try something like example.com.");
      setLocked(!ok);
      if (ok) {
        started.current = domain;
        load();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, domain, user]);

  const rescan = async () => {
    setRefreshing(true);
    setError(null);
    await load(true);
    setRefreshing(false);
  };

  if (!report) {
    return (
      <View style={s.screen}>
        <Aurora />
        <Stack.Screen options={{ headerShown: false }} />
        <ReportNav domain={domain} />
        {locked ? (
          <SignInGate
            title={`You’ve used your ${FREE_SCANS} free scans`}
            body={`Sign in to scan ${domain} and every other domain, free.`}
            onDismiss={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            image={STAGE.scan}
            word="Unlock"
          />
        ) : error ? (
          <View style={s.center}>
            <View style={s.errorIcon}>
              <Icon ios="exclamationmark.triangle.fill" material="warning" size={22} color={color.fail} />
            </View>
            <Text style={[type.title, { fontSize: 24, textAlign: "center" }]}>Couldn’t scan {domain}</Text>
            <Text style={[type.body, { textAlign: "center", marginTop: 8 }]}>{error}</Text>
            <PrimaryButton
              label="Try again"
              style={{ marginTop: 24, alignSelf: "stretch" }}
              onPress={() => {
                setError(null);
                load();
              }}
            />
          </View>
        ) : (
          <ScanProgress domain={domain} arrived={arrived} />
        )}
      </View>
    );
  }

  const o = report.overall;
  const failedChecks = (o.excluded ?? []).filter((k) => k !== "dkim" || !o.dkim_unverified);
  const { scored, health } = buildRows(report);
  const passing = [...scored, ...health].filter((c) => c.ok).length;

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <ReportNav domain={report.domain} onShare={share} scrollY={scrollY} score={o.overall_score} grade={o.grade} />
      <OffscreenShareCard report={report} cardRef={cardRef} />
      <Animated.ScrollView
        ref={scroll}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={!isWeb}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={rescan} tintColor={color.accentSoft} />}
      >
        {/* The website's results hero: the stamped passport, drifting behind the shield as you scroll */}
        <View pointerEvents="none" style={{ position: "absolute", left: -(width - Math.min(width, 620)) / 2, top: 0, width, height: 460 }}>
          <PhotoPlane photo={PHOTO.passportStamped} width={width} height={460} focus={0.72} opacity={0.42} scrollY={scrollY} />
          <View style={[StyleSheet.absoluteFill, gradient(BOTTOM_SCRIM)]} />
        </View>
        <View style={{ alignItems: "center", marginBottom: -4 }}>
          <Eyebrow>Domain passport · Public DNS</Eyebrow>
        </View>
        <ReportHero report={report} scrollY={scrollY} onFix={() => scroll.current?.scrollTo({ y: Math.max(0, fixesY - 12), animated: true })} />
        <Text style={[type.caption, { textAlign: "center", marginTop: 16 }]}>
          Scanned {timeAgo(report.scanned_at)}
        </Text>

        {error && <Note tone={color.fail} title="Rescan failed" body={error} />}
        {o.incomplete && (
          <Note tone={color.sky} title="Partial score" body={`${failedChecks.map((k) => k.toUpperCase()).join(", ")} couldn’t be checked (DNS didn’t answer). Pull down to rescan.`} />
        )}
        {o.caps.length > 0 && (
          <Note
            tone={color.warn}
            title={o.capped_by ? `Grade capped at ${o.overall_score} (would be ${o.uncapped_score})` : `Can’t score above ${Math.min(...o.caps.map((c) => c.max))} until fixed`}
            body={o.caps.map((c) => `• ${c.reason}`).join("\n")}
          />
        )}

        <View onLayout={(e) => setFixesY(e.nativeEvent.layout.y)}>
          <Heading help="records" aside={report.generated_records?.length ? `${report.generated_records.length} record${report.generated_records.length === 1 ? "" : "s"}` : undefined}>Records to publish</Heading>
        </View>
        <Reveal scrollY={scrollY}>
          <FixRecords report={report} />
        </Reveal>

        <Reveal scrollY={scrollY}>
          <Heading>Get alerts</Heading>
          <WatchCard domain={report.domain} />
        </Reveal>

        <Reveal scrollY={scrollY}>
          <Heading help="layers" aside={`${passing} of ${scored.length + health.length} passing`}>Scored layers</Heading>
          <Card style={{ paddingVertical: 4 }}>
            {scored.map((c, i) => (
              <CheckItem key={c.key} row={c} report={report} first={i === 0} index={i} />
            ))}
          </Card>
        </Reveal>

        {health.length > 0 && (
          <Reveal scrollY={scrollY}>
            <Heading help="health" aside="Not weighted">Health checks</Heading>
            <Card style={{ paddingVertical: 4 }}>
              {health.map((c, i) => (
                <CheckItem key={c.key} row={c} report={report} first={i === 0} index={scored.length + i} />
              ))}
            </Card>
          </Reveal>
        )}

        {/* Only real history: at least two different days or scores, never a row of identical bars */}
        {new Set(history.map((h) => `${new Date(h.scanned_at * 1000).toDateString()}|${h.score}`)).size > 1 && <HistoryChart points={history} />}

        <SecondaryButton
          label={refreshing ? "Rescanning…" : "Rescan now"}
          onPress={() => !refreshing && rescan()}
          icon={<Icon ios="arrow.clockwise" material="refresh" size={15} color={color.accent} />}
          style={{ alignSelf: "center", marginTop: 28 }}
          accessibilityLabel="Rescan now"
        />
        <ResultFeedback report={report} />
      </Animated.ScrollView>
    </View>
  );
}

/**
 * While the scan runs: a live list of the checks. The server answers in one response, so
 * the list reveals its steps at a steady pace, then holds on the last lookup until the
 * answer actually arrives; only then do Blocklists and Scoring tick off.
 */
function ScanProgress({ domain, arrived }: { domain: string; arrived: boolean }) {
  const reduce = useReduceMotion();
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [pulse] = useState(() => new Animated.Value(0));
  const HOLD = SCAN_STEPS.length - 2; // "Checking blocklists" stays active until the response lands
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => {
      setStep((n) => Math.min(n + 1, HOLD));
      setElapsed(Math.floor((Date.now() - started) / 1000));
    }, 700);
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: !isWeb }));
    if (!reduce) loop.start();
    return () => {
      clearInterval(t);
      loop.stop();
    };
  }, [pulse, reduce, HOLD]);
  const current = arrived ? SCAN_STEPS.length : step;
  const opacity = reduce ? 1 : pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.35, 1, 0.35] });

  return (
    <ScrollView contentContainerStyle={s.seq}>
      {/* Same spot as the report's shield: when the verdict lands, it lights up in place */}
      <ScanShield />
      <Text style={[type.title, { fontSize: 26, textAlign: "center", marginTop: 4 }]} accessibilityRole="header">
        {arrived ? "Scan complete" : "Checking"}
      </Text>
      <Text style={s.seqDomain} numberOfLines={2}>
        {domain}
      </Text>
      <View style={s.seqList} accessibilityLiveRegion="polite" accessibilityLabel={arrived ? "All checks done" : `Now: ${SCAN_STEPS[current]}`}>
        {SCAN_STEPS.map((name, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <View key={name} style={[s.seqRow, active && s.seqRowOn]}>
              {done ? (
                <Icon ios="checkmark.circle.fill" material="check_circle" size={18} color={color.accent} />
              ) : active ? (
                <Animated.View style={[s.seqDot, { opacity }]} />
              ) : (
                <View style={[s.seqDot, { backgroundColor: color.lineStrong }]} />
              )}
              <Text style={[s.seqName, done && { color: color.inkMuted }, active && { color: color.ink }]}>{name}</Text>
              {active && <Text style={s.seqNow}>now</Text>}
            </View>
          );
        })}
      </View>
      <Text style={[type.caption, { marginTop: 18, textAlign: "center" }]}>
        {elapsed >= 8 && !arrived ? "The server is waking up. The first scan can take up to a minute." : "Reading public DNS. Usually a few seconds."}
      </Text>
    </ScrollView>
  );
}

function Note({ tone, title, body }: { tone: string; title: string; body: string }) {
  return (
    <View style={[s.note, { borderColor: `${tone}55`, backgroundColor: `${tone}10` }]}>
      <Text style={[s.noteTitle, { color: tone }]}>{title}</Text>
      <Text style={type.small}>{body}</Text>
    </View>
  );
}

function CheckItem({ row, report, first, index }: { row: CheckRow; report: ScanReport; first: boolean; index: number }) {
  const [open, setOpen] = useState(false);
  const [fill] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(fill, { toValue: Math.max(0, Math.min(100, row.pct)), duration: 700, delay: 120 + index * 45, easing: Easing.out(Easing.exp), useNativeDriver: false }).start();
  }, [fill, row.pct, index]);

  const result = (report.results as Record<string, { raw_record?: string; issues?: { description: string }[] } | undefined>)[row.key];
  const recs = report.recommendations.filter((r) => row.sources.includes(r.source));
  const tint = toneColor(row.tone);
  const stateColor = row.ok ? tint : row.state === "Not configured" || row.tone === "fail" ? color.fail : row.state === "Selector not found" ? color.sky : color.inkDim;

  return (
    <View style={[s.check, !first && s.divider]}>
      <View style={s.checkTop}>
      <Pressable
        style={{ flex: 1 }}
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          if (!isWeb) Haptics.selectionAsync().catch(() => {});
          setOpen((v) => !v);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${row.name}, ${row.state ?? row.desc}, ${row.value}`}
      >
        <View style={s.checkHead}>
          <Text style={s.checkName}>{row.name}</Text>
          <Text style={[s.checkValue, { color: row.pct > 0 ? tint : color.inkDim }]}>{row.value}</Text>
          <Icon ios={open ? "chevron.up" : "chevron.down"} material={open ? "expand_less" : "expand_more"} size={14} color={color.inkDim} />
        </View>
        <Text style={[type.caption, { marginBottom: 9 }, row.state ? { color: stateColor } : null]} numberOfLines={1}>
          {row.state ?? row.desc}
        </Text>
        <View style={s.track}>
          <Animated.View style={[s.fill, { backgroundColor: tint, width: fill.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) }]} />
        </View>
      </Pressable>
      {/* outside the row's button, so it is its own control for touch and screen readers */}
      <HelpTip topic={row.key as HelpKey} />
      </View>

      {open && (
        <View style={s.detail}>
          {!!result?.raw_record && (
            <Text style={s.raw} selectable numberOfLines={6}>
              {result.raw_record}
            </Text>
          )}
          {recs.length > 0 ? (
            recs.map((r, i) => <Fix key={i} rec={r} compact />)
          ) : result?.issues?.length ? (
            result.issues.map((iss, i) => (
              <Text key={i} style={[type.small, { marginTop: 4 }]}>
                • {iss.description}
              </Text>
            ))
          ) : (
            <Text style={type.small}>No issues found for {row.name}.</Text>
          )}
          <Tap onPress={() => openLearn(row.learn)} style={s.learnLink} accessibilityRole="link">
            <Text style={s.learnText}>How {row.name} works</Text>
            <Icon ios="arrow.right" material="arrow_forward" size={13} color={color.accentSoft} />
          </Tap>
        </View>
      )}
    </View>
  );
}

function HistoryChart({ points }: { points: HistoryPoint[] }) {
  const last = points.slice(0, 20).reverse(); // oldest → newest
  const delta = last[last.length - 1].score - last[0].score;
  return (
    <>
      <Heading aside={delta === 0 ? "No change" : `${delta > 0 ? "+" : ""}${delta} since first scan`} asideColor={delta > 0 ? color.pass : delta < 0 ? color.fail : undefined}>
        Score history
      </Heading>
      <Card>
        <View style={s.chart} accessibilityLabel={`Scores over time: ${last.map((p) => p.score).join(", ")}`}>
          {last.map((p, i) => (
            <View key={`${i}-${p.scanned_at}`} style={s.barSlot}>
              <View style={[s.bar, { height: `${Math.max(4, p.score)}%`, backgroundColor: i === last.length - 1 ? color.accent : "rgba(227,255,128,0.28)" }]} />
            </View>
          ))}
        </View>
        <View style={s.chartAxis}>
          <Text style={type.caption}>{new Date(last[0].scanned_at * 1000).toLocaleDateString()}</Text>
          <Text style={type.caption}>{new Date(last[last.length - 1].scanned_at * 1000).toLocaleDateString()}</Text>
        </View>
      </Card>
    </>
  );
}

function Fix({ rec, compact }: { rec: Recommendation; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(rec.fix);
    track("record_copied");
    if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const sc = severityColor(rec.severity);
  const body = (
    <>
      <View style={s.fixHead}>
        <View style={[s.sevPill, { backgroundColor: `${sc}1f` }]}>
          <Text style={[s.sevText, { color: sc }]}>{rec.severity}</Text>
        </View>
        <Text style={type.caption}>
          {rec.source.toUpperCase()} · {rec.effort} fix
        </Text>
      </View>
      <Text style={s.fixText}>{rec.description}</Text>
      {!!rec.fix && (
        <Tap onPress={copy} style={s.fixBox} accessibilityRole="button" accessibilityLabel="Copy fix" haptic={false}>
          <Text style={s.fixCode} selectable>
            {rec.fix}
          </Text>
          <View style={s.copyRow}>
            <Icon ios={copied ? "checkmark" : "doc.on.doc"} material={copied ? "check" : "content_copy"} size={13} color={color.accentSoft} />
            <Text style={s.copy}>{copied ? "Copied" : "Copy"}</Text>
          </View>
        </Tap>
      )}
    </>
  );
  return compact ? <View style={{ marginTop: 12 }}>{body}</View> : <Card style={{ marginBottom: 10 }}>{body}</Card>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  errorIcon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(248,113,113,0.12)", marginBottom: 18 },
  // One centred reading column: phones fill it, iPad and wide screens get a composed column
  content: { width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 18, paddingBottom: 56 },

  note: { marginTop: 16, padding: 14, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth },
  noteTitle: { ...font.bodySemi, fontSize: 14, marginBottom: 4 },

  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  gainRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  gainName: { ...font.bodySemi, fontSize: 15, color: color.ink, marginBottom: 1 },
  gainPts: { ...font.display, fontSize: 18, color: color.accentSoft, fontVariant: ["tabular-nums"] },

  check: { paddingVertical: 13 },
  checkHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  checkName: { flex: 1, ...font.bodySemi, fontSize: 15.5, color: color.ink },
  checkTop: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  checkValue: { ...font.mono, fontSize: 12.5, fontVariant: ["tabular-nums"] },
  track: { height: 4, borderRadius: 2, backgroundColor: "rgba(232,240,210,0.12)", overflow: "hidden" },
  fill: { height: 4, borderRadius: 2 },
  detail: { marginTop: 12, padding: 14, borderRadius: radius.control, backgroundColor: "rgba(0,0,0,0.35)" },
  raw: { ...font.mono, fontSize: 11.5, lineHeight: 17, color: color.inkMuted, marginBottom: 4 },
  learnLink: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, alignSelf: "flex-start" },
  learnText: { ...font.bodySemi, fontSize: 13.5, color: color.accentSoft },

  chart: { height: 96, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 8 },
  barSlot: { width: 10, height: "100%", justifyContent: "flex-end" },
  bar: { borderRadius: 5, minHeight: 4 },
  chartAxis: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },

  fixHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  sevPill: { paddingHorizontal: 8, height: 22, borderRadius: 6, justifyContent: "center" },
  sevText: { ...font.bodySemi, fontSize: 11.5, textTransform: "capitalize" },
  fixText: { ...font.body, fontSize: 14.5, lineHeight: 21, color: color.ink },
  fixBox: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.45)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  fixCode: { ...font.mono, fontSize: 12, lineHeight: 18, color: color.pass },
  copyRow: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-end", marginTop: 8 },
  copy: { ...font.bodySemi, fontSize: 12, color: color.accentSoft },

  seq: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 24, paddingBottom: 32 },
  seqDomain: { ...font.mono, fontSize: 16, color: color.accentSoft, marginTop: 4, textAlign: "center" },
  seqList: { marginTop: 22, padding: 6, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  seqRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.control },
  seqRowOn: { backgroundColor: alpha(color.accent, 0.1) },
  seqDot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 4, backgroundColor: color.accent },
  seqName: { ...font.bodyMedium, fontSize: 15, color: color.inkDim, flex: 1 },
  seqNow: { ...type.label, color: color.accentSoft },
});
