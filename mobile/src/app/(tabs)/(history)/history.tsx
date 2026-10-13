import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Animated, LayoutAnimation, Pressable, StyleSheet, Text, View } from "react-native";
import { Aurora } from "../../../components/Aurora";
import { PHOTO, PhotoHeader } from "../../../components/PhotoHeader";
import { Reveal } from "../../../components/Reveal";
import { SecondaryButton, Tap } from "../../../components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { DomainLogo } from "../../../components/DomainLogo";
import { GradeChip } from "../../../components/GradeChip";
import { Icon } from "../../../components/Icon";
import { openReport } from "../../../lib/nav";
import { useAccount } from "../../../lib/account";
import { loadRecent, removeRecent, syncRecent, type RecentScan } from "../../../lib/recent";
import { color, font, isWeb, type } from "../../../lib/theme";

export default function History() {
  const [list, setList] = useState<RecentScan[] | null>(null);
  const { user } = useAccount();
  const [scrollY] = useState(() => new Animated.Value(0));

  useFocusEffect(
    useCallback(() => {
      loadRecent().then(setList);
      // Signed in: pull scans made on other devices (offline keeps the local list)
      if (user) syncRecent().then(setList).catch(() => {});
    }, [user]),
  );

  return (
    <View style={s.screen}>
      <Aurora />
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <Animated.FlatList
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: !isWeb })}
        ListHeaderComponent={
          <>
            <PhotoHeader
              photo={PHOTO.monitor}
              scrollY={scrollY}
              eyebrow="Watching public DNS"
              title="History"
              lead={user ? "Your scans from every device. Tap one for a fresh report." : "Domains you’ve scanned on this device. Tap one for a fresh report."}
              focus={0.8}
            />
            {!user && (
              <Tap onPress={() => router.push("/account")} style={s.banner} accessibilityRole="button">
                <Icon ios="icloud" material="cloud" size={18} color={color.accentSoft} />
                <Text style={s.bannerText}>Sign in to keep your history on every device</Text>
                <Icon ios="chevron.right" material="chevron_right" size={14} color={color.inkDim} />
              </Tap>
            )}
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
            <Tap onPress={() => openReport(item.domain)} style={s.row} accessibilityRole="button">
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

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", marginBottom: 14, paddingHorizontal: 14, height: 48, borderRadius: 12, backgroundColor: "rgba(45,212,191,0.10)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(94,234,212,0.35)" },
  bannerText: { ...font.bodySemi, flex: 1, fontSize: 14, color: color.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  domain: { ...font.mono, fontSize: 15.5, color: color.ink },
  meta: { ...type.caption, marginTop: 3 },
  empty: { alignItems: "center", gap: 12, paddingTop: 60, paddingHorizontal: 20 },
  emptyTitle: { ...type.heading },
  emptyText: { ...type.small, textAlign: "center", maxWidth: 320 },
});
