import { useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { STAGE, StageHero } from "../../../components/Stage";
import { CountUp } from "../../../components/CountUp";
import { DomainLogo } from "../../../components/DomainLogo";
import { GradeChip } from "../../../components/GradeChip";
import { Icon } from "../../../components/Icon";
import { Reveal } from "../../../components/Reveal";
import { SignInGate } from "../../../components/SignInGate";
import { Skeleton } from "../../../components/Skeleton";
import { Tap } from "../../../components/ui";
import { useAccount } from "../../../lib/account";
import { api, ApiError, cleanDomain } from "../../../lib/api";
import { cells, MATRIX, MAX_COMPARE, PRESETS, type Cell, type Tone } from "../../../lib/compare";
import { openReport } from "../../../lib/nav";
import { pushRecent } from "../../../lib/recent";
import { color, font, isWeb, radius, type } from "../../../lib/theme";
import type { ScanReport } from "../../../lib/types";

type Entry = { data?: ScanReport; error?: string };
const TONE: Record<Tone, string> = { good: color.pass, warn: color.warn, fail: color.fail, neutral: color.inkDim };

export default function Compare() {
  const { user } = useAccount();
  if (!user) {
    return (
      <View style={s.screen}>
        <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
          <SignInGate title="Compare domains side by side" body="Put up to four domains next to each other: vendors, competitors or your own brands. Sign in to use it." image={STAGE.compare} word="Compare" />
        </SafeAreaView>
      </View>
    );
  }
  return <CompareSignedIn />;
}

function CompareSignedIn() {
  const [domains, setDomains] = useState<string[]>([]);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "diff" | "gaps">("all");
  const [scrollY] = useState(() => new Animated.Value(0));
  const [scrollX] = useState(() => new Animated.Value(0));
  const cardW = Math.min(300, useWindowDimensions().width * 0.74);

  // Scan whatever isn't scanned yet; each result lands as it arrives
  const show = (next: string[]) => {
    setDomains(next);
    next.forEach((d) => {
      if (entries[d]) return;
      setEntries((e) => ({ ...e, [d]: {} }));
      api.scan(d).then(
        (r) => {
          setEntries((e) => ({ ...e, [d]: { data: r } }));
          pushRecent({ domain: r.domain, grade: r.overall.grade, score: r.overall.overall_score, at: r.scanned_at });
        },
        (err) => setEntries((e) => ({ ...e, [d]: { error: err instanceof ApiError ? err.message : "Scan failed." } })),
      );
    });
  };

  const add = () => {
    const d = cleanDomain(input);
    if (!d) return setInputError("Enter a domain like yourcompany.com");
    if (domains.includes(d)) return setInputError(`${d} is already in the comparison.`);
    if (domains.length >= MAX_COMPARE) return setInputError(`Compare up to ${MAX_COMPARE} domains at a time.`);
    show([...domains, d]);
    setInput("");
    setInputError(null);
  };

  const loaded = domains.map((d) => entries[d]?.data).filter((r): r is ScanReport => !!r);
  const allLoaded = domains.length > 1 && loaded.length === domains.length;
  const table = Object.fromEntries(loaded.map((r) => [r.domain, cells(r)]));
  const sorted = [...loaded].sort((a, b) => b.overall.overall_score - a.overall.overall_score);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];

  const differs = (key: (typeof MATRIX)[number]["key"]) => new Set(loaded.map((r) => table[r.domain][key].text)).size > 1;
  const hasGap = (key: (typeof MATRIX)[number]["key"]) => loaded.some((r) => table[r.domain][key].ok === false);
  const rows = MATRIX.filter((m) => !allLoaded || filter === "all" || (filter === "diff" ? differs(m.key) : hasGap(m.key)));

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
            <StageHero image={STAGE.compare} word="Compare" scrollY={scrollY} focusY={0.32} eyebrow="Vendor risk · Side by side" lead="Put vendors, competitors or your own brands side by side, check by check." />

            <View style={[s.inputRow, inputError && { borderColor: color.fail }]}>
              <Icon ios="plus.circle" material="add_circle" size={18} color={color.inkDim} />
              <TextInput
                value={input}
                onChangeText={(t) => (setInput(t), setInputError(null))}
                placeholder={domains.length >= MAX_COMPARE ? `Up to ${MAX_COMPARE} domains` : "Add a domain"}
                placeholderTextColor={color.inkDim}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="done"
                onSubmitEditing={add}
                editable={domains.length < MAX_COMPARE}
                style={s.input}
                accessibilityLabel="Domain to compare"
              />
              <Tap onPress={add} style={s.addBtn} accessibilityRole="button" accessibilityLabel="Add domain">
                <Text style={s.addText}>Add</Text>
              </Tap>
            </View>
            {inputError && <Text style={s.error}>{inputError}</Text>}

            {/* Matchups to start from, swiped sideways: the centred card is full size */}
            {domains.length === 0 && (
              <View style={{ marginTop: 22 }}>
                <Text style={[type.label, { marginBottom: 10 }]}>Or start with a matchup</Text>
                <Animated.ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={cardW + 12}
                  decelerationRate="fast"
                  style={{ marginHorizontal: -20 }}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
                  scrollEventThrottle={16}
                  onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: !isWeb })}
                >
                  {PRESETS.map((p, i) => {
                    const at = i * (cardW + 12);
                    const r = [at - cardW, at, at + cardW];
                    return (
                      <Animated.View key={p.label} style={{ width: cardW, transform: [{ scale: scrollX.interpolate({ inputRange: r, outputRange: [0.92, 1, 0.92], extrapolate: "clamp" }) }], opacity: scrollX.interpolate({ inputRange: r, outputRange: [0.55, 1, 0.55], extrapolate: "clamp" }) }}>
                        <Tap onPress={() => show(p.domains)} style={s.preset} accessibilityRole="button" accessibilityLabel={`Compare ${p.label}: ${p.domains.join(", ")}`}>
                          <View style={s.presetLogos}>
                            {p.domains.map((d, j) => (
                              <View key={d} style={[s.presetLogo, { marginLeft: j ? -12 : 0, zIndex: 9 - j }]}>
                                <DomainLogo domain={d} size={40} />
                              </View>
                            ))}
                          </View>
                          <Text style={s.presetName}>{p.label}</Text>
                          <Text style={type.caption} numberOfLines={1}>
                            {p.domains.join("  vs  ")}
                          </Text>
                          <View style={s.presetGo}>
                            <Text style={s.presetGoText}>Compare</Text>
                            <Icon ios="arrow.right" material="arrow_forward" size={14} color={color.accentInk} />
                          </View>
                        </Tap>
                      </Animated.View>
                    );
                  })}
                </Animated.ScrollView>
              </View>
            )}

            {/* The domains in the order added; the leader is highlighted */}
            <View style={{ marginTop: 18, gap: 8 }}>
              {domains.map((d, i) => {
                const e = entries[d];
                const r = e?.data;
                const leads = allLoaded && r === best;
                const scanning = !r && !e?.error;
                return (
                  <Reveal key={d} index={i}>
                    <Tap onPress={() => r && openReport(r.domain)} style={[s.slot, leads && s.slotLead]} accessibilityRole="button" accessibilityLabel={r ? `${d}, score ${r.overall.overall_score}. Open report` : scanning ? `${d}, scanning` : d}>
                      <DomainLogo domain={d} size={38} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.slotDomain} numberOfLines={1}>
                          {d}
                        </Text>
                        {scanning ? (
                          <Skeleton width={84} height={10} radius={5} style={{ marginTop: 5 }} />
                        ) : r ? (
                          <Text style={[type.caption, leads ? { color: color.pass } : null]} numberOfLines={1}>
                            {leads ? "Leads · " : ""}
                            <CountUp value={r.overall.overall_score} style={[type.caption, leads ? { color: color.pass } : null]} />
                            /100
                          </Text>
                        ) : (
                          <Text style={[type.caption, { color: color.fail }]} numberOfLines={1}>
                            {e?.error}
                          </Text>
                        )}
                      </View>
                      {r ? <GradeChip grade={r.overall.grade} size={30} /> : scanning ? <Skeleton width={30} height={30} radius={10} /> : null}
                      <Pressable
                        onPress={() => {
                          setDomains(domains.filter((x) => x !== d));
                          setEntries(({ [d]: _, ...rest }) => rest);
                        }}
                        hitSlop={12}
                        accessibilityLabel={`Remove ${d}`}
                      >
                        <Icon ios="xmark" material="close" size={15} color={color.inkDim} />
                      </Pressable>
                    </Tap>
                  </Reveal>
                );
              })}
            </View>

            {domains.length === 1 && <Text style={[type.small, { marginTop: 14, textAlign: "center" }]}>Add one more domain to compare.</Text>}

            {allLoaded && best && worst && best !== worst && (
              <View style={s.verdict}>
                <Icon ios="trophy.fill" material="emoji_events" size={18} color={color.warn} />
                <Text style={s.verdictText}>
                  <Text style={s.bold}>{best.domain}</Text> leads with {best.overall.overall_score}. <Text style={s.bold}>{worst.domain}</Text> trails by {best.overall.overall_score - worst.overall.overall_score} points.
                </Text>
              </View>
            )}

            {loaded.length > 1 && (
              <>
                <View style={s.filters} accessibilityRole="tablist">
                  {(
                    [
                      ["all", "All checks"],
                      ["diff", `Differences${allLoaded ? ` (${MATRIX.filter((m) => differs(m.key)).length})` : ""}`],
                      ["gaps", `Gaps${allLoaded ? ` (${MATRIX.filter((m) => hasGap(m.key)).length})` : ""}`],
                    ] as const
                  ).map(([k, label]) => (
                    <Pressable key={k} onPress={() => setFilter(k)} style={[s.filter, filter === k && s.filterOn]} accessibilityRole="tab" accessibilityState={{ selected: filter === k }}>
                      <Text style={[s.filterText, filter === k && { color: color.ink }]}>{label}</Text>
                    </Pressable>
                  ))}
                </View>

                {/* Logo header so each column is recognisable without reading */}
                <View style={s.headRow}>
                  {loaded.map((r) => (
                    <View key={r.domain} style={s.headCell}>
                      <DomainLogo domain={r.domain} size={22} />
                    </View>
                  ))}
                </View>

                <View style={s.matrix}>
                  {rows.map((m, i) => (
                    <Reveal key={m.key} index={i} style={[s.row, i > 0 && s.rowDivider]}>
                      <View style={s.rowHead}>
                        <Text style={s.rowName}>{m.name}</Text>
                        <Text style={s.rowRfc}>{m.rfc}</Text>
                      </View>
                      <View style={s.cellRow}>
                        {loaded.map((r) => (
                          <CellView key={r.domain} cell={table[r.domain][m.key]} domain={r.domain} check={m.name} />
                        ))}
                      </View>
                    </Reveal>
                  ))}
                  {rows.length === 0 && <Text style={[type.small, { padding: 16, textAlign: "center" }]}>{filter === "diff" ? "These domains are set up the same way." : "No gaps. Every domain passes every check."}</Text>}
                </View>
              </>
            )}
          </Animated.ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function CellView({ cell, domain, check }: { cell: Cell; domain: string; check: string }) {
  const c = TONE[cell.tone];
  return (
    <View style={[s.cell, { backgroundColor: `${c}14`, borderColor: `${c}40` }]} accessible accessibilityLabel={`${domain}, ${check}: ${cell.text}`}>
      <Text style={[s.cellText, { color: c }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {cell.text}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 40 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10, height: 52, marginTop: 20, paddingLeft: 14, paddingRight: 6, borderRadius: radius.control + 2, backgroundColor: color.surface, borderWidth: 1, borderColor: color.lineStrong },
  input: { ...font.mono, flex: 1, minWidth: 0, height: "100%", fontSize: 15.5, color: color.ink },
  addBtn: { height: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: color.accent },
  addText: { ...font.bodySemi, fontSize: 15, color: color.accentInk },
  error: { ...font.body, fontSize: 13, color: color.fail, marginTop: 8 },
  preset: { gap: 6, padding: 18, minHeight: 190, borderRadius: radius.card + 4, backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  presetLogos: { flexDirection: "row", marginBottom: 10 },
  presetLogo: { borderRadius: 14, borderWidth: 3, borderColor: color.surfaceHigh },
  presetName: { ...font.display, fontSize: 22, lineHeight: 25, letterSpacing: -0.5, color: color.ink },
  presetGo: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: "auto", height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: color.accent },
  presetGoText: { ...font.bodySemi, fontSize: 13.5, color: color.accentInk },
  slot: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  slotLead: { borderColor: "rgba(74,222,128,0.45)", backgroundColor: "rgba(74,222,128,0.06)" },
  slotDomain: { ...font.mono, fontSize: 15, color: color.ink },
  verdict: { flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 16, padding: 14, borderRadius: radius.card, backgroundColor: "rgba(251,191,36,0.07)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(251,191,36,0.3)" },
  verdictText: { ...font.body, flex: 1, fontSize: 14.5, lineHeight: 20, color: color.inkMuted },
  bold: { ...font.bodySemi, color: color.ink },
  filters: { flexDirection: "row", marginTop: 22, padding: 3, borderRadius: radius.control, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  filter: { flex: 1, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  filterOn: { backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  filterText: { ...font.bodySemi, fontSize: 13, color: color.inkDim },
  headRow: { flexDirection: "row", gap: 6, marginTop: 16, paddingHorizontal: 12 },
  headCell: { flex: 1, alignItems: "center" },
  matrix: { marginTop: 8, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.line, overflow: "hidden" },
  row: { padding: 12, gap: 8 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  rowName: { ...font.bodySemi, fontSize: 14.5, color: color.ink },
  rowRfc: { ...type.caption },
  cellRow: { flexDirection: "row", gap: 6 },
  cell: { flex: 1, height: 32, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  cellText: { ...font.mono, fontSize: 12.5 },
});
