import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { Link, router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Aurora } from "../../../components/Aurora";
import { CountUp } from "../../../components/CountUp";
import { PassportStory } from "../../../components/PassportStory";
import { DomainLogo } from "../../../components/DomainLogo";
import { Reveal } from "../../../components/Reveal";
import { GradeChip } from "../../../components/GradeChip";
import { Icon } from "../../../components/Icon";
import { SearchCapsule } from "../../../components/SearchCapsule";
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
  const [scrollY] = useState(() => new Animated.Value(0));
  const scroll = useRef<ScrollView>(null);
  const input = useRef<TextInput>(null);

  const focusSearch = () => {
    scroll.current?.scrollTo({ y: 0, animated: true });
    setTimeout(() => input.current?.focus(), 250);
  };

  return (
    <View style={s.screen}>
      <Aurora />
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <Animated.ScrollView
            ref={scroll}
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
          >
            <View style={s.brandRow}>
              <View style={s.mark}>
                <Icon ios="checkmark.shield.fill" material="verified_user" size={17} color={color.accentInk} />
              </View>
              <Text style={s.brand}>MailGuard</Text>
              <Pressable onPress={showWalkthrough} style={({ pressed }) => [s.round, { marginLeft: "auto" }, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel="How MailGuard works" accessibilityHint="Replays the introduction">
                <Icon ios="questionmark" material="question_mark" size={17} color={color.inkMuted} />
              </Pressable>
              <Pressable onPress={() => router.push("/account")} style={({ pressed }) => [s.round, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={user ? `Account, signed in as ${user.email}` : "Sign in"}>
                {user ? <Text style={s.accountInitial}>{user.email[0].toUpperCase()}</Text> : <Icon ios="person.crop.circle" material="account_circle" size={20} color={color.inkMuted} />}
              </Pressable>
            </View>

            {/* Orient: what this is, and the search, in the first screen */}
            <Text style={s.kicker}>Email domain security</Text>
            <Text style={[type.hero, s.hero]} accessibilityRole="header">
              Can someone fake email <Text style={{ color: color.accentSoft }}>from your domain?</Text>
            </Text>
            <Text style={[type.body, s.lead]}>Enter a domain to check SPF, DKIM, DMARC, MX and blocklists. You get a score and the exact fix.</Text>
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

            {/* Choose: four plain doors */}
            <Heading>What do you want to do?</Heading>
            <View style={s.grid}>
              {ACTIONS.map((a, i) => (
                <Reveal key={a.title} index={i} style={s.cell}>
                  <Tap
                    onPress={() => (a.href ? router.push(a.href) : focusSearch())}
                    style={s.action}
                    accessibilityRole="button"
                    accessibilityLabel={`${a.title}. ${a.sub}`}
                  >
                    <View style={s.actionIcon}>
                      <Icon ios={a.ios} material={a.material} size={20} color={color.accent} />
                    </View>
                    <Text style={s.actionTitle}>{a.title}</Text>
                    <Text style={s.actionSub}>{a.sub}</Text>
                  </Tap>
                </Reveal>
              ))}
            </View>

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
            <PassportStory scrollY={scrollY} onSkip={focusSearch} />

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

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 40 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", ...gradient("linear-gradient(135deg, #5eead4 0%, #14b8a6 100%)"), backgroundColor: color.accent },
  brand: { ...font.display, fontSize: 19, color: color.ink, letterSpacing: -0.3 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  accountInitial: { ...font.bodySemi, fontSize: 16, color: color.accentSoft },
  kicker: { ...type.label, color: color.accentSoft, marginTop: 30 },
  hero: { marginTop: 10 },
  lead: { marginTop: 12, maxWidth: 520 },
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
