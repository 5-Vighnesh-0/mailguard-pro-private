import { useMemo, useState } from "react";
import { Animated, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Aurora } from "../../../components/Aurora";
import { Icon } from "../../../components/Icon";
import { PHOTO, PhotoHeader } from "../../../components/PhotoHeader";
import { Reveal } from "../../../components/Reveal";
import { Tap } from "../../../components/ui";
import { openLearn } from "../../../lib/nav";
import { PROTOCOLS } from "../../../lib/protocols";
import { color, font, isWeb, radius, type } from "../../../lib/theme";

export default function Learn() {
  const [q, setQ] = useState("");
  const [scrollY] = useState(() => new Animated.Value(0));
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? PROTOCOLS.filter((p) => `${p.short} ${p.name} ${p.rfc} ${p.keywords}`.toLowerCase().includes(s)) : PROTOCOLS;
  }, [q]);

  return (
    <View style={s.screen}>
      <Aurora accent={0.3} />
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
            <PhotoHeader
              photo={PHOTO.learn}
              scrollY={scrollY}
              eyebrow="Learn & reference · RFC guide"
              title="Learn"
              lead={`Plain-English guides to all ${PROTOCOLS.length} checks: what each record does, common mistakes and how to fix them.`}
              opacity={0.7}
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
          </>
        }
        ListEmptyComponent={<Text style={s.empty}>Nothing matches “{q}”.</Text>}
        renderItem={({ item, index }) => (
          <Reveal index={index}>
            <Tap onPress={() => openLearn(item.id)} style={s.card} accessibilityRole="button" accessibilityLabel={`${item.short}: ${item.tagline}`}>
              <View style={{ flex: 1 }}>
                <View style={s.cardHead}>
                  <Text style={s.short}>{item.short}</Text>
                  <Text style={s.rfc}>{item.rfc}</Text>
                </View>
                <Text style={s.tagline}>{item.tagline}</Text>
              </View>
              <Icon ios="chevron.right" material="chevron_right" size={16} color={color.inkDim} />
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
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 48, marginTop: 20, marginBottom: 16, paddingHorizontal: 14, borderRadius: radius.control, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  searchInput: { flex: 1, minWidth: 0, height: "100%", color: color.ink, fontSize: 15, ...font.body },
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, marginBottom: 10, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  short: { ...font.display, fontSize: 18, color: color.ink, letterSpacing: -0.3 },
  rfc: { ...font.mono, fontSize: 11, color: color.inkDim },
  tagline: { ...type.small, marginTop: 5 },
  empty: { ...type.small, textAlign: "center", marginTop: 40 },
});
