import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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
import { loadRecent, type RecentScan } from "../../../lib/recent";
import { color, font, gradient, isWeb, radius, type } from "../../../lib/theme";

const EXAMPLES = ["github.com", "stripe.com", "paypal.com", "amazon.com"];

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
  const [searchY, setSearchY] = useState(0);

  return (
    <View style={s.screen}>
      <Aurora />
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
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
                <Icon ios="checkmark.shield.fill" material="verified_user" size={17} color="#fff" />
              </View>
              <Text style={s.brand}>MailGuard</Text>
              <Pressable onPress={() => router.push("/account")} style={({ pressed }) => [s.account, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={user ? `Account, signed in as ${user.email}` : "Sign in"}>
                {user ? <Text style={s.accountInitial}>{user.email[0].toUpperCase()}</Text> : <Icon ios="person.crop.circle" material="account_circle" size={20} color={color.inkMuted} />}
              </Pressable>
            </View>

            <PassportStory scrollY={scrollY} onSkip={() => scroll.current?.scrollTo({ y: Math.max(0, searchY - 12), animated: true })} />

            {/* The proof, as measured (benchmark in the repo): planted faults, then counted */}
            <Reveal scrollY={scrollY} style={s.proof}>
              <Text style={s.proofTitle}>We planted faults on purpose, then counted.</Text>
              <View style={s.proofRow}>
                <View style={s.proofCell}>
                  <Text style={s.proofNum}>
                    <CountUp value={35} style={s.proofNum} />
                    <Text style={s.proofOf}> / 35</Text>
                  </Text>
                  <Text style={type.caption}>labeled faults detected by MailGuard, with 0 false positives</Text>
                </View>
                <View style={s.proofCell}>
                  <Text style={[s.proofNum, { color: color.inkMuted }]}>
                    <CountUp value={23} style={[s.proofNum, { color: color.inkMuted }]} />
                    <Text style={s.proofOf}> / 27</Text>
                  </Text>
                  <Text style={type.caption}>detected by checkdmarc, of the faults it covers</Text>
                </View>
              </View>
            </Reveal>

            <View onLayout={(e) => setSearchY(e.nativeEvent.layout.y)}>
              <Text style={[type.title, s.hero]} accessibilityRole="header">
                Now check your own{"\n"}
                <Text style={{ color: color.accentSoft }}>domain’s passport.</Text>
              </Text>
              <Text style={[type.body, s.lead]}>
                Having an SPF record isn’t the same as being protected. MailGuard checks SPF, DKIM, DMARC, MX and blocklists for your domain and tells you exactly what to fix.
              </Text>
              <View style={{ marginTop: 22 }}>
                <SearchCapsule onSubmit={openReport} />
              </View>
            </View>

            <View style={s.chips}>
              <Text style={type.caption}>Try</Text>
              {EXAMPLES.map((d) => (
                <Tap key={d} onPress={() => openReport(d)} style={s.chip} accessibilityRole="button" accessibilityLabel={`Scan ${d}`}>
                  <DomainLogo domain={d} size={18} />
                  <Text style={s.chipText}>{d}</Text>
                </Tap>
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
                    <Reveal key={r.domain} index={i}>
                      <Tap onPress={() => openReport(r.domain)} style={[s.row, i > 0 && s.divider]} accessibilityRole="button">
                        <DomainLogo domain={r.domain} size={34} />
                        <View style={{ flex: 1 }}>
                          <Text style={s.rowDomain}>{r.domain}</Text>
                          <Text style={type.caption}>{r.score} / 100</Text>
                        </View>
                        <GradeChip grade={r.grade} size={28} />
                        <Icon ios="chevron.right" material="chevron_right" size={16} color={color.inkDim} />
                      </Tap>
                    </Reveal>
                  ))}
                </Card>
              </>
            )}

            {user ? (
              <View style={s.footnote}>
                <Icon ios="lock.fill" material="lock" size={13} color={color.inkDim} />
                <Text style={type.caption}>Public DNS records only. We never touch your mailbox.</Text>
              </View>
            ) : (
              <Pressable onPress={() => router.push("/account")} style={s.footnote} accessibilityRole="button">
                <Icon ios="sparkles" material="auto_awesome" size={13} color={left ? color.accentSoft : color.warn} />
                <Text style={type.caption}>
                  {left ? `${left} of ${FREE_SCANS} free scans left. ` : "Free scans used up. "}
                  <Text style={{ color: color.accentSoft }}>Sign in for unlimited</Text>
                </Text>
              </Pressable>
            )}
          </Animated.ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 22, paddingTop: 18, paddingBottom: 40 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    ...gradient("linear-gradient(135deg, #3a74ff 0%, #1d47c9 100%)"),
    backgroundColor: color.accent,
  },
  brand: { ...font.display, fontSize: 18, color: "#fff", letterSpacing: -0.3 },
  account: { marginLeft: "auto", width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  accountInitial: { ...font.bodySemi, fontSize: 15, color: color.accentSoft },
  hero: { marginTop: 34 },
  proof: { marginTop: 22, padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  proofTitle: { ...font.bodySemi, fontSize: 15, color: "#fff" },
  proofRow: { flexDirection: "row", gap: 14, marginTop: 12 },
  proofCell: { flex: 1, gap: 4 },
  proofNum: { ...font.display, fontSize: 30, lineHeight: 34, color: "#fff", letterSpacing: -0.6 },
  proofOf: { ...font.bodyMedium, fontSize: 16, color: color.inkDim },
  lead: { marginTop: 16, maxWidth: 520 },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 18 },
  chip: { flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 6, paddingRight: 11, paddingVertical: 6, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.04)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  chipText: { ...font.mono, fontSize: 12.5, color: color.inkMuted },
  more: { ...font.bodySemi, fontSize: 13, color: color.accentSoft },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowDomain: { ...font.mono, fontSize: 15, color: "#fff", marginBottom: 2 },
  footnote: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 36 },
});
