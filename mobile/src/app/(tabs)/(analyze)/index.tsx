import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { Link, router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useReduceMotion } from "../../../lib/motion";
import { SafeAreaView } from "react-native-safe-area-context";
import { CountUp } from "../../../components/CountUp";
import { PassportStory } from "../../../components/PassportStory";
import { DomainLogo } from "../../../components/DomainLogo";
import { Reveal } from "../../../components/Reveal";
import { GradeChip } from "../../../components/GradeChip";
import { Icon } from "../../../components/Icon";
import { SearchCapsule } from "../../../components/SearchCapsule";
import { GLOBE_VIDEO, LiveMark, STAGE, StageHero } from "../../../components/Stage";
import { Card, Heading, Tap } from "../../../components/ui";
import { useAccount } from "../../../lib/account";
import { FREE_SCANS, freeUsed } from "../../../lib/gate";
import { openReport } from "../../../lib/nav";
import { showWalkthrough } from "../../../lib/onboarding";
import { loadRecent, type RecentScan } from "../../../lib/recent";
import { alpha, color, font, gradient, isWeb, radius, type } from "../../../lib/theme";

const EXAMPLES = ["github.com", "stripe.com", "paypal.com"];

type Action = { title: string; sub: string; ios: SFSymbol; material: AndroidSymbol; href?: Href };
const ACTIONS: Action[] = [
  { title: "Check a domain", sub: "Score its email security", ios: "shield.lefthalf.filled", material: "shield" },
  { title: "Check an email", sub: "Is this message fake?", ios: "doc.text.magnifyingglass", material: "find_in_page", href: "/message" },
  { title: "See my history", sub: "Domains you scanned", ios: "clock.arrow.circlepath", material: "history", href: "/history" },
  { title: "Learn the basics", sub: "SPF, DKIM, DMARC in plain words", ios: "book", material: "menu_book", href: "/learn" },
];

/**
 * Scan home. The journey, top to bottom: orient (what this is, search right there) →
 * choose (four plain quick actions) → pick up where you left off (recent) → the one
 * peak, a real passport opened and stamped → proof → privacy. Nothing gates the search.
 */
export default function Scan() {
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const { user } = useAccount();
  const [used, setUsed] = useState(0);
  useFocusEffect(
    useCallback(() => {
      loadRecent().then(setRecent);
      freeUsed().then((l) => setUsed(l.length));
    }, []),
  );
  const left = Math.max(0, FREE_SCANS - used);
  const { height: screenH } = useWindowDimensions();
  const [scrollY] = useState(() => new Animated.Value(0));
  const scroll = useRef<ScrollView>(null);
  const input = useRef<TextInput>(null);

  const focusSearch = () => {
    scroll.current?.scrollTo({ y: 0, animated: true });
    setTimeout(() => input.current?.focus(), 250);
  };

  return (
    <View style={s.screen}>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <Animated.ScrollView
            ref={scroll}
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
          >
            {/* Orient: what this is, and the search, in the first screen, over the stamp photograph */}
            <StageHero
              image={STAGE.scan}
              video={GLOBE_VIDEO}
              word="Scan"
              bleed={22}
              height={Math.round(Math.min(720, screenH * 0.8))}
              focusY={0.3}
              scrollY={scrollY}
              eyebrow="Email domain security"
              top={
                <View style={s.brandRow}>
                  <LiveMark size={36} />
                  <Text style={s.brand}>MailGuard</Text>
                  <Pressable onPress={showWalkthrough} style={({ pressed }) => [s.round, { marginLeft: "auto" }, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel="How MailGuard works" accessibilityHint="Replays the introduction">
                    <Icon ios="questionmark" material="question_mark" size={17} color={color.inkMuted} />
                  </Pressable>
                  <Pressable onPress={() => router.push("/account")} style={({ pressed }) => [s.round, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={user ? `Account, signed in as ${user.email}` : "Sign in"}>
                    {user ? <Text style={s.accountInitial}>{user.email[0].toUpperCase()}</Text> : <Icon ios="person.crop.circle" material="account_circle" size={20} color={color.inkMuted} />}
                  </Pressable>
                </View>
              }
              headline={
                <Text style={[type.hero, s.hero]} accessibilityRole="header">
                  Can someone fake email <Text style={{ color: color.accent }}>from your domain?</Text>
                </Text>
              }
              lead="Enter a domain to check SPF, DKIM, DMARC, MX and blocklists. You get a score and the exact fix."
            >
              <View style={{ marginTop: 20 }}>
                <SearchCapsule onSubmit={openReport} inputRef={input} />
              </View>
              <View style={s.chips}>
                <Text style={type.caption}>Try</Text>
                {EXAMPLES.map((d) => (
                  <Tap key={d} onPress={() => openReport(d)} style={s.chip} accessibilityRole="button" accessibilityLabel={`Scan ${d}`}>
                    <DomainLogo domain={d} size={20} />
                    <Text style={s.chipText}>{d}</Text>
                  </Tap>
                ))}
              </View>
            </StageHero>

            {/* Choose: four plain doors */}
            <Heading>What do you want to do?</Heading>
            <View style={s.grid}>
              {ACTIONS.map((a, i) => (
                <Reveal key={a.title} index={i} style={s.cell}>
                  <Tap
                    onPress={() => (a.href ? router.push(a.href) : focusSearch())}
                    style={[s.action, i === 0 && s.actionMain]}
                    accessibilityRole="button"
                    accessibilityLabel={`${a.title}. ${a.sub}`}
                  >
                    <View style={[s.actionIcon, i === 0 && { backgroundColor: alpha(color.accentInk, 0.12) }]}>
                      <Icon ios={a.ios} material={a.material} size={20} color={i === 0 ? color.accentInk : color.accent} />
                    </View>
                    <Text style={[s.actionTitle, i === 0 && { color: color.accentInk }]}>{a.title}</Text>
                    <Text style={[s.actionSub, i === 0 && { color: alpha(color.accentInk, 0.75) }]}>{a.sub}</Text>
                  </Tap>
                </Reveal>
              ))}
            </View>

            {/* Signature: the grade stamp slams down as it scrolls into view */}
            <StampMoment scrollY={scrollY} />

            {recent.length > 0 && (
              <>
                <Heading
                  aside={
                    recent.length > 3 ? (
                      <Link href="/history" style={s.more}>
                        See all
                      </Link>
                    ) : undefined
                  }
                >
                  Recent scans
                </Heading>
                <Card style={{ paddingVertical: 4 }}>
                  {recent.slice(0, 3).map((r, i) => (
                    <Tap key={r.domain} onPress={() => openReport(r.domain)} style={[s.row, i > 0 && s.divider]} accessibilityRole="button" accessibilityLabel={`${r.domain}, score ${r.score}, grade ${r.grade}. Open report`}>
                      <DomainLogo domain={r.domain} size={34} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.rowDomain} numberOfLines={1}>
                          {r.domain}
                        </Text>
                        <Text style={type.caption}>{r.score} / 100</Text>
                      </View>
                      <GradeChip grade={r.grade} size={28} />
                      <Icon ios="chevron.right" material="chevron_right" size={16} color={color.inkDim} />
                    </Tap>
                  ))}
                </Card>
              </>
            )}

            {/* The peak: a real domain passport, opened and stamped */}
            <View style={s.storyHead}>
              <Text style={type.heading} accessibilityRole="header">
                How a check works
              </Text>
              <Text style={[type.small, { marginTop: 4 }]}>Open a real passport and follow one email through the checkpoints.</Text>
            </View>
            <PassportStory scrollY={scrollY} onSkip={focusSearch} scrollTo={(y) => scroll.current?.scrollTo({ y, animated: true })} />

            {/* Proof, as measured (benchmark in the repo): planted faults, then counted */}
            <Reveal scrollY={scrollY} style={s.proof}>
              <Text style={s.proofTitle}>We planted faults on purpose, then counted.</Text>
              <View style={s.proofRow}>
                <View style={s.proofCell}>
                  <Text style={s.proofNum}>
                    <CountUp value={35} style={s.proofNum} />
                    <Text style={s.proofOf}> / 35</Text>
                  </Text>
                  <Text style={type.caption}>labeled faults found by MailGuard, with 0 false alarms</Text>
                </View>
                <View style={s.proofCell}>
                  <Text style={[s.proofNum, { color: color.inkMuted }]}>
                    <CountUp value={23} style={[s.proofNum, { color: color.inkMuted }]} />
                    <Text style={s.proofOf}> / 27</Text>
                  </Text>
                  <Text style={type.caption}>found by checkdmarc, of the faults it covers</Text>
                </View>
              </View>
            </Reveal>

            {/* Resolve: what we touch, and what an account adds */}
            <View style={s.footer}>
              <View style={s.footRow}>
                <Icon ios="lock.fill" material="lock" size={14} color={color.accentSoft} />
                <Text style={[type.small, { flex: 1 }]}>Public DNS records only. We never touch your mailbox.</Text>
              </View>
              {!user && (
                <Tap onPress={() => router.push("/account")} style={s.footRow} accessibilityRole="button" accessibilityLabel={`${left} of ${FREE_SCANS} free scans left. Sign in for unlimited`}>
                  <Icon ios="sparkles" material="auto_awesome" size={14} color={left ? color.accentSoft : color.warn} />
                  <Text style={[type.small, { flex: 1 }]}>
                    {left ? `${left} of ${FREE_SCANS} free scans left. ` : "Free scans used up. "}
                    <Text style={{ color: color.accentSoft, ...font.bodySemi }}>Sign in for unlimited</Text>
                  </Text>
                </Tap>
              )}
            </View>
          </Animated.ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

/**
 * One grade, stamped: as this block scrolls up the screen the stamp drops from above,
 * overshoots and settles at a tilt (scroll-driven, UI thread). Reduce Motion shows it placed.
 */
function StampMoment({ scrollY }: { scrollY: Animated.Value }) {
  const reduce = useReduceMotion();
  const { height } = useWindowDimensions();
  const [y, setY] = useState<number | null>(null);
  const from = (y ?? 0) - height * 0.9;
  const p = y == null || reduce ? null : scrollY.interpolate({ inputRange: [from, from + height * 0.35], outputRange: [0, 1], extrapolate: "clamp" });
  const stamp = p && {
    opacity: p.interpolate({ inputRange: [0, 0.5, 0.7], outputRange: [0, 0.2, 1] }),
    transform: [
      { scale: p.interpolate({ inputRange: [0, 0.7, 0.82, 1], outputRange: [2.4, 0.92, 1.04, 1] }) },
      { rotate: p.interpolate({ inputRange: [0, 1], outputRange: ["-28deg", "-9deg"] }) },
    ],
  };
  const ink = p && { opacity: p.interpolate({ inputRange: [0.68, 0.75, 1], outputRange: [0, 0.9, 0.35] }), transform: [{ scale: p.interpolate({ inputRange: [0.68, 1], outputRange: [0.8, 1.5], extrapolate: "clamp" }) }] };
  return (
    <View style={s.stampRow} onLayout={(e) => setY(e.nativeEvent.layout.y)}>
      <View style={s.stampBox}>
        <Animated.View style={[s.stampInk, ink]} />
        <Animated.View style={[s.stamp, stamp]}>
          <Text style={s.stampGrade}>A</Text>
          <Text style={s.stampSmall}>VERIFIED</Text>
        </Animated.View>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.stampTitle}>One grade, stamped in seconds.</Text>
        <Text style={[type.small, { marginTop: 6 }]}>SPF, DKIM, DMARC and MX scored out of 100, blocklists checked, and the exact record to fix it.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  actionMain: { backgroundColor: color.accent, borderColor: color.accent },
  stampRow: { flexDirection: "row", alignItems: "center", gap: 20, marginTop: 40, marginBottom: 8 },
  stampBox: { width: 112, height: 112, alignItems: "center", justifyContent: "center" },
  stampInk: { position: "absolute", width: 100, height: 100, borderRadius: 50, backgroundColor: alpha(color.accent, 0.25) },
  stamp: { width: 104, height: 104, borderRadius: 52, borderWidth: 4, borderColor: color.accent, alignItems: "center", justifyContent: "center", backgroundColor: alpha(color.accent, 0.06) },
  stampGrade: { ...font.black, fontSize: 50, lineHeight: 54, color: color.accent },
  stampSmall: { ...font.monoBold, fontSize: 9.5, letterSpacing: 2, color: color.accent, marginTop: -4 },
  stampTitle: { ...font.display, fontSize: 24, lineHeight: 27, letterSpacing: -0.6, color: color.ink },
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 22, paddingTop: 0, paddingBottom: 40 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", ...gradient("linear-gradient(135deg, #e3ff80 0%, #a8d600 100%)"), backgroundColor: color.accent },
  brand: { ...font.display, fontSize: 19, color: color.ink, letterSpacing: -0.3 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  accountInitial: { ...font.bodySemi, fontSize: 16, color: color.accentSoft },
  hero: { marginTop: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 14 },
  chip: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 36, paddingLeft: 7, paddingRight: 12, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  chipText: { ...font.mono, fontSize: 12.5, color: color.inkMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexBasis: "46%", flexGrow: 1 },
  action: { minHeight: 124, padding: 14, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  actionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: alpha(color.accent, 0.12), marginBottom: 12 },
  actionTitle: { ...font.bodySemi, fontSize: 15.5, color: color.ink },
  actionSub: { ...type.caption, color: color.inkMuted, marginTop: 3 },
  more: { ...font.bodySemi, fontSize: 14, color: color.accentSoft, padding: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingVertical: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowDomain: { ...font.mono, fontSize: 15, color: color.ink, marginBottom: 2 },
  storyHead: { marginTop: 40, marginBottom: 6 },
  proof: { marginTop: 22, padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  proofTitle: { ...font.bodySemi, fontSize: 15, color: color.ink },
  proofRow: { flexDirection: "row", gap: 14, marginTop: 12 },
  proofCell: { flex: 1, gap: 4 },
  proofNum: { ...font.display, fontSize: 30, lineHeight: 34, color: color.ink, letterSpacing: -0.6 },
  proofOf: { ...font.bodyMedium, fontSize: 16, color: color.inkDim },
  footer: { marginTop: 28, gap: 6 },
  footRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
});
