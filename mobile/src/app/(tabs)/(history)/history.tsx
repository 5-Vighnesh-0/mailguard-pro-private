import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, LayoutAnimation, Pressable, StyleSheet, Text, View } from "react-native";
import { Aurora } from "../../../components/Aurora";
import { Reveal } from "../../../components/Reveal";
import { Tap } from "../../../components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { DomainLogo } from "../../../components/DomainLogo";
import { GradeChip } from "../../../components/GradeChip";
import { Icon } from "../../../components/Icon";
import { openReport } from "../../../lib/nav";
import { useAccount } from "../../../lib/account";
import { loadRecent, removeRecent, syncRecent, type RecentScan } from "../../../lib/recent";
import { color, font, type } from "../../../lib/theme";

export default function History() {
  const [list, setList] = useState<RecentScan[] | null>(null);
  const { user } = useAccount();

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
      <Text style={s.title}>History</Text>
      <Text style={s.lead}>{user ? "Your scans from every device. Tap one for a fresh report." : "Domains you’ve scanned on this device. Tap one for a fresh report."}</Text>
      {!user && (
        <Tap onPress={() => router.push("/account")} style={s.banner} accessibilityRole="button">
          <Icon ios="icloud" material="cloud" size={18} color={color.accentSoft} />
          <Text style={s.bannerText}>Sign in to keep your history on every device</Text>
          <Icon ios="chevron.right" material="chevron_right" size={14} color={color.inkDim} />
        </Tap>
      )}
      <FlatList
        data={list ?? []}
        keyExtractor={(r) => r.domain}
        contentContainerStyle={{ width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 32 }}
        ListEmptyComponent={
          list ? (
            <View style={s.empty}>
              <Icon ios="clock" material="history" size={32} color={color.inkDim} />
              <Text style={s.emptyText}>No scans yet. Analyze a domain from the Scan tab and it will show up here.</Text>
            </View>
          ) : null
        }
        renderItem={({ item, index }) => (
          <Reveal index={index}>
            <Tap onPress={() => openReport(item.domain)} style={s.row} accessibilityRole="button">
              <DomainLogo domain={item.domain} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={s.domain}>{item.domain}</Text>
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
  title: { ...type.title, width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 20, paddingTop: 20 },
  lead: { ...type.small, width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 20, marginTop: 6, marginBottom: 18 },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", marginHorizontal: 20, marginBottom: 14, paddingHorizontal: 14, height: 48, borderRadius: 12, backgroundColor: "rgba(47,107,255,0.10)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(122,162,255,0.35)" },
  bannerText: { ...font.bodySemi, flex: 1, fontSize: 14, color: "#fff" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  domain: { ...font.mono, fontSize: 15.5, color: "#fff" },
  meta: { ...type.caption, marginTop: 3 },
  empty: { alignItems: "center", gap: 12, paddingTop: 60, paddingHorizontal: 20 },
  emptyText: { ...type.small, textAlign: "center" },
});
