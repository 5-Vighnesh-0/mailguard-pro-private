import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CONTACT, EFFECTIVE, type Section } from "../lib/legal";
import { color, font, type } from "../lib/theme";

export function LegalDoc({ title, sections }: { title: string; sections: Section[] }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 40 }]}>
      <Text style={s.title}>{title}</Text>
      <Text style={type.caption}>Effective {EFFECTIVE}</Text>
      {__DEV__ && !CONTACT && (
        <View style={s.warn}>
          <Text style={s.warnText}>Set EXPO_PUBLIC_CONTACT_EMAIL in mobile/.env before release: the contact line below is empty.</Text>
        </View>
      )}
      {sections.map((sec) => (
        <View key={sec.heading} style={s.section}>
          <Text style={s.heading} accessibilityRole="header">
            {sec.heading}
          </Text>
          {sec.body.map((p) => (
            <Text key={p.slice(0, 40)} style={s.body}>
              {p}
            </Text>
          ))}
        </View>
      ))}
      <View style={s.section}>
        <Text style={s.heading} accessibilityRole="header">
          Contact
        </Text>
        <Text style={s.body}>Questions or requests: {CONTACT || "—"}</Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.void },
  content: { width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 22, paddingTop: 20 },
  title: { ...font.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.5, color: color.ink, marginBottom: 4 },
  section: { marginTop: 24 },
  heading: { ...font.bodySemi, fontSize: 17, color: color.ink, marginBottom: 8 },
  body: { ...font.body, fontSize: 15, lineHeight: 22, color: color.inkMuted, marginBottom: 10 },
  warn: { marginTop: 16, padding: 12, borderRadius: 10, backgroundColor: "rgba(251,191,36,0.08)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(251,191,36,0.35)" },
  warnText: { ...font.body, fontSize: 13, color: color.warn },
});
