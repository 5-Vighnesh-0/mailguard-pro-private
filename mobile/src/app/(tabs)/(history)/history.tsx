import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Animated, LayoutAnimation, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useReduceMotion } from "../../../lib/motion";
import { STAGE, StageHero } from "../../../components/Stage";
import { Reveal } from "../../../components/Reveal";
import { SecondaryButton, Tap } from "../../../components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { DomainLogo } from "../../../components/DomainLogo";
import { GradeChip } from "../../../components/GradeChip";
import { Icon } from "../../../components/Icon";
import { openReport } from "../../../lib/nav";
import { useAccount } from "../../../lib/account";
import { loadRecent, removeRecent, syncRecent, type RecentScan } from "../../../lib/recent";
import { alpha, color, font, isWeb, type } from "../../../lib/theme";

export default function History() {
  const [list, setList] = useState<RecentScan[] | null>(null);
  const { user } = useAccount();
  const [scrollY] = useState(() => new Animated.Value(0));
  const [headH, setHeadH] = useState(0);

  useFocusEffect(
    useCallback(() => {
      loadRecent().then(setList);
      // Signed in: pull scans made on other devices (offline keeps the local list)
      if (user) syncRecent().then(setList).catch(() => {});
    }, [user]),
  );

  return (
    <View style={s.screen}>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <Animated.FlatList
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
        ListHeaderComponent={
          <>
            <View onLayout={(e) => setHeadH(e.nativeEvent.layout.height)}>
            <StageHero
              image={STAGE.history}
              word="History"
              scrollY={scrollY}
              focusY={0.08}
              eyebrow={list?.length ? `${list.length} domain${list.length === 1 ? "" : "s"} on record` : "Watching public DNS"}
              lead={user ? "Your scans from every device. Tap one for a fresh report." : "Domains you’ve scanned on this device. Tap one for a fresh report."}
            />
            {!user && (
              <Tap onPress={() => router.push("/account")} style={s.banner} accessibilityRole="button">
                <Icon ios="icloud" material="cloud" size={18} color={color.accentSoft} />
                <Text style={s.bannerText}>Sign in to keep your history on every device</Text>
                <Icon ios="chevron.right" material="chevron_right" size={14} color={color.inkDim} />
              </Tap>
            )}
            </View>
          </>
        }
        data={list ?? []}
        keyExtractor={(r) => r.domain}
        contentContainerStyle={{ width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 32 }}
        ListEmptyComponent={
          list ? (
            <View style={s.empty}>
              <Icon ios="clock" material="history" size={32} color={color.inkDim} />
              <Text style={s.emptyTitle}>No scans yet</Text>
              <Text style={s.emptyText}>Every domain you check shows up here, so you can reopen its report or see if it improved.</Text>
              <SecondaryButton label="Scan your first domain" onPress={() => router.navigate("/")} style={{ marginTop: 8 }} />
            </View>
          ) : null
        }
        renderItem={({ item, index }) => (
          <Reveal index={index}>
            <Tap onPress={() => openReport(item.domain)} style={s.row} accessibilityRole="button" accessibilityLabel={`${item.domain}, score ${item.score}, grade ${item.grade}. Open report`}>
              <Spine scrollY={scrollY} y={headH + index * ROW} first={index === 0} last={index === (list?.length ?? 0) - 1} />
              <DomainLogo domain={item.domain} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.domain} numberOfLines={1}>
                  {item.domain}
                </Text>
                <Text style={s.meta}>
                  {item.score}/100 · {new Date(item.at * 1000).toLocaleDateString()}
                </Text>
              </View>
              <GradeChip grade={item.grade} size={30} />
              <Pressable
                onPress={() =>
                  removeRecent(item.domain).then((next) => {
                    // The row closes and the rest slide up, instead of the list jumping
                    LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));
                    setList(next);
                  })
                }
                hitSlop={12}
                accessibilityLabel={`Remove ${item.domain}`}
              >
                <Icon ios="xmark" material="close" size={16} color={color.inkDim} />
              </Pressable>
            </Tap>
          </Reveal>
        )}
      />
      </SafeAreaView>
    </View>
  );
}

/** Fixed row height, so each row's place on the spine is known without measuring. */
const ROW = 72;

/**
 * The timeline spine down the left of the list: each row's segment and node light lime as
 * the row passes the lower third of the screen, so the line fills as you scroll back in time.
 */
function Spine({ scrollY, y, first, last }: { scrollY: Animated.Value; y: number; first: boolean; last: boolean }) {
  const reduce = useReduceMotion();
  const { height } = useWindowDimensions();
  const at = y - height * 0.7;
  const lit = reduce ? 1 : scrollY.interpolate({ inputRange: [at - 60, at], outputRange: [0, 1], extrapolate: "clamp" });
  const grow = reduce ? 1 : scrollY.interpolate({ inputRange: [at - 60, at], outputRange: [0.6, 1], extrapolate: "clamp" });
  return (
    <View style={s.spine} pointerEvents="none">
      <View style={[s.track, first && { top: ROW / 2 }, last && { bottom: ROW / 2 }]} />
      <Animated.View style={[s.track, s.trackLit, first && { top: ROW / 2 }, last && { bottom: ROW / 2 }, { opacity: lit }]} />
      <Animated.View style={[s.node, { transform: [{ scale: grow }] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 6, backgroundColor: color.accent, opacity: lit }]} />
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  spine: { width: 14, alignSelf: "stretch", alignItems: "center", justifyContent: "center", marginVertical: -14 },
  track: { position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: color.lineStrong },
  trackLit: { backgroundColor: color.accent },
  node: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: color.accent, backgroundColor: color.void, overflow: "hidden" },
  screen: { flex: 1, backgroundColor: color.void },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", marginBottom: 14, paddingHorizontal: 14, height: 48, borderRadius: 12, backgroundColor: alpha(color.accent, 0.08), borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(color.accent, 0.35) },
  bannerText: { ...font.bodySemi, flex: 1, fontSize: 14, color: color.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 14, height: ROW, paddingVertical: 14 },
  domain: { ...font.mono, fontSize: 15.5, color: color.ink },
  meta: { ...type.caption, marginTop: 3 },
  empty: { alignItems: "center", gap: 12, paddingTop: 60, paddingHorizontal: 20 },
  emptyTitle: { ...type.heading },
  emptyText: { ...type.small, textAlign: "center", maxWidth: 320 },
});
