import { useMemo, useState, type ReactNode } from "react";
import { Animated, StyleSheet, Text, TextInput, View } from "react-native";
import { useReduceMotion } from "../../../lib/motion";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "../../../components/Icon";
import { STAGE, StageHero } from "../../../components/Stage";
import { Reveal } from "../../../components/Reveal";
import { Tap } from "../../../components/ui";
import { openLearn } from "../../../lib/nav";
import { PROTOCOLS } from "../../../lib/protocols";
import { color, font, isWeb, radius, type } from "../../../lib/theme";

export default function Learn() {
  const [q, setQ] = useState("");
  const [scrollY] = useState(() => new Animated.Value(0));
  const [headH, setHeadH] = useState(0);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? PROTOCOLS.filter((p) => `${p.short} ${p.name} ${p.rfc} ${p.keywords}`.toLowerCase().includes(s)) : PROTOCOLS;
  }, [q]);

  return (
    <View style={s.screen}>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <Animated.FlatList
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
        data={list}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ width: "100%", maxWidth: 620, alignSelf: "center", padding: 20, paddingTop: 0, paddingBottom: 32 }}
        ListHeaderComponent={
          <>
            <View onLayout={(e) => setHeadH(e.nativeEvent.layout.height)}>
            <StageHero
              image={STAGE.learn}
              word="Learn"
              scrollY={scrollY}
              focusY={0.2}
              eyebrow="Plain English · RFC guide"
              lead={`Guides to all ${PROTOCOLS.length} checks: what each record does, common mistakes and how to fix them.`}
            />
            <View style={s.search}>
              <Icon ios="magnifyingglass" material="search" size={18} color={color.inkDim} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search protocols, tags, RFCs"
                placeholderTextColor={color.inkDim}
                autoCapitalize="none"
                autoCorrect={false}
                style={s.searchInput}
              />
            </View>
            </View>
          </>
        }
        ListEmptyComponent={<Text style={s.empty}>Nothing matches “{q}”.</Text>}
        renderItem={({ item, index }) => (
          <Reveal index={index}>
            <Deck scrollY={scrollY} y={headH + index * (CARD + GAP)}>
              <Tap onPress={() => openLearn(item.id)} style={s.card} accessibilityRole="button" accessibilityLabel={`${item.short}: ${item.tagline}`}>
                <View style={{ flex: 1 }}>
                  <View style={s.cardHead}>
                    <Text style={s.short}>{item.short}</Text>
                    <Text style={s.rfc}>{item.rfc}</Text>
                  </View>
                  <Text style={s.tagline} numberOfLines={2}>
                    {item.tagline}
                  </Text>
                </View>
                <View style={s.go}>
                  <Icon ios="arrow.up.right" material="north_east" size={16} color={color.accentInk} />
                </View>
              </Tap>
            </Deck>
          </Reveal>
        )}
      />
      </SafeAreaView>
    </View>
  );
}

/** Fixed card height and gap, so each card's place in the deck is known without measuring. */
const CARD = 112;
const GAP = 10;
const TOP = 24;

/**
 * Stacking deck: as a card reaches the top of the list it slows (as if pinned), shrinks and
 * dims while the next card slides over it. Later cells draw on top, so the overlap is natural.
 */
function Deck({ scrollY, y, children }: { scrollY: Animated.Value; y: number; children: ReactNode }) {
  const reduce = useReduceMotion();
  if (reduce) return <>{children}</>;
  const r = [y - TOP, y - TOP + CARD + GAP];
  return (
    <Animated.View
      style={{
        opacity: scrollY.interpolate({ inputRange: r, outputRange: [1, 0.35], extrapolate: "clamp" }),
        transform: [
          { translateY: scrollY.interpolate({ inputRange: r, outputRange: [0, (CARD + GAP) * 0.75], extrapolate: "clamp" }) },
          { scale: scrollY.interpolate({ inputRange: r, outputRange: [1, 0.9], extrapolate: "clamp" }) },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  go: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: color.accent },
  screen: { flex: 1, backgroundColor: color.void },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 48, marginTop: 20, marginBottom: 16, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  searchInput: { flex: 1, minWidth: 0, height: "100%", color: color.ink, fontSize: 15, ...font.body },
  card: { flexDirection: "row", alignItems: "center", gap: 12, height: CARD, paddingHorizontal: 18, marginBottom: GAP, borderRadius: radius.card, backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  short: { ...font.black, fontSize: 28, lineHeight: 30, color: color.ink, letterSpacing: -0.8 },
  rfc: { ...font.mono, fontSize: 11, color: color.inkDim },
  tagline: { ...type.small, marginTop: 5 },
  empty: { ...type.small, textAlign: "center", marginTop: 40 },
});
