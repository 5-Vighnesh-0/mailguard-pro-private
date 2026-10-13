import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { Aurora } from "../../../../components/Aurora";
import { Icon } from "../../../../components/Icon";
import { Heading, Tap } from "../../../../components/ui";
import { PROTOCOLS, type TokenKind } from "../../../../lib/protocols";
import { color, font, radius, type } from "../../../../lib/theme";

const TOKEN_COLOR: Record<TokenKind, string> = { prefix: color.accentSoft, mechanism: color.sky, qualifier: color.accentSoft, tag: color.pass };
const OUTCOME_COLOR = { pass: color.pass, fail: color.fail, warn: color.warn, info: color.sky, neutral: color.inkDim };
const LEVEL_COLOR = { critical: color.fail, high: color.fail, medium: color.warn };

export default function LearnDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = PROTOCOLS.find((x) => x.id === id) ?? PROTOCOLS[0];
  const [copied, setCopied] = useState(false);
  const headerHeight = useHeaderHeight();

  const copy = async () => {
    await Clipboard.setStringAsync(p.example);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.void }}>
    <Aurora accent={0.3} />
    <ScrollView contentContainerStyle={[s.content, { paddingTop: headerHeight + 12 }]} scrollIndicatorInsets={{ top: headerHeight }}>
      <Stack.Screen options={{ title: p.short }} />

      <View style={s.pills}>
        {[p.rfc, p.host, p.layer].map((t) => (
          <Text key={t} style={s.pill}>
            {t}
          </Text>
        ))}
      </View>
      <Text style={s.name}>{p.name}</Text>
      <Text style={s.tagline}>{p.tagline}</Text>
      {p.intro.map((para, i) => (
        <Text key={i} style={s.body}>
          {para}
        </Text>
      ))}
      <View style={s.analogy}>
        <Text style={s.body}>
          <Text style={{ color: color.accentSoft, ...font.bodySemi }}>In plain terms: </Text>
          {p.analogy}
        </Text>
      </View>

      <Heading>Quick facts</Heading>
      <View style={s.card}>
        {p.facts.map(([k, v], i) => (
          <View key={k} style={[s.factRow, i > 0 && s.divider]}>
            <Text style={s.factKey}>{k}</Text>
            <Text style={s.factVal}>{v}</Text>
          </View>
        ))}
      </View>

      <Heading>Record anatomy</Heading>
      <View style={s.card}>
        <Text style={s.record}>
          {p.tokens.map((t, i) => (
            <Text key={i} style={{ color: TOKEN_COLOR[t.kind] }}>
              {t.text}
              {i < p.tokens.length - 1 ? " " : ""}
            </Text>
          ))}
        </Text>
        {p.tokens.map((t, i) => (
          <View key={i} style={[s.tokenRow, s.divider]}>
            <Text style={[s.tokenLabel, { color: TOKEN_COLOR[t.kind] }]}>{t.label}</Text>
            <Text style={s.small}>
              <Text style={{ ...font.mono, color: color.ink }}>{t.text}</Text> · {t.desc}
            </Text>
          </View>
        ))}
      </View>

      {p.table && (
        <>
          <Heading>{p.table.title}</Heading>
          <View style={s.card}>
            {p.table.rows.map((row, i) => (
              <View key={i} style={[{ paddingVertical: 10 }, i > 0 && s.divider]}>
                <Text style={{ color: color.ink, ...font.monoBold }}>
                  {row[0]} <Text style={{ color: color.inkDim, ...font.mono }}>· {row[1]}</Text>
                </Text>
                {row.slice(2).map((cell, j) => (
                  <Text key={j} style={[s.small, { marginTop: 3 }]}>
                    <Text style={{ color: color.inkDim }}>{p.table!.cols[j + 2]}: </Text>
                    {cell}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </>
      )}

      <Heading>Possible results</Heading>
      <View style={s.outcomes}>
        {p.outcomes.map((o) => (
          <View key={o.name} style={s.outcome}>
            <View style={[s.dot, { backgroundColor: OUTCOME_COLOR[o.tone] }]} />
            <Text style={s.small}>{o.name}</Text>
          </View>
        ))}
      </View>

      <Heading>Common mistakes</Heading>
      {p.mistakes.map((m) => (
        <View key={m.title} style={[s.card, { marginBottom: 10 }]}>
          <Text style={[s.level, { color: LEVEL_COLOR[m.level] }]}>
            {m.level} · {m.tag}
          </Text>
          <Text style={s.mistakeTitle}>{m.title}</Text>
          <Text style={[s.small, { marginTop: 4 }]}>{m.body}</Text>
          <Text style={[s.small, { marginTop: 8, color: color.pass }]}>Fix: {m.fix}</Text>
        </View>
      ))}

      <Heading>Rollout checklist</Heading>
      <View style={s.card}>
        {p.checklist.map((c, i) => (
          <View key={c} style={[s.checkRow, i > 0 && s.divider]}>
            <Text style={s.checkNum}>{i + 1}</Text>
            <Text style={[s.small, { flex: 1 }]}>{c}</Text>
          </View>
        ))}
      </View>

      <Heading>Example</Heading>
      <Tap onPress={copy} style={s.example} accessibilityRole="button" accessibilityLabel="Copy example">
        <Text style={s.exampleCode} selectable>
          {p.example}
        </Text>
        <Text style={s.copy}>{copied ? "Copied" : "Copy"}</Text>
      </Tap>

      <Tap onPress={() => Linking.openURL(p.rfcUrl)} style={s.rfcButton} accessibilityRole="link">
        <Text style={s.rfcText}>Read {p.rfc}</Text>
        <Icon ios="arrow.up.right" material="open_in_new" size={14} color={color.accentSoft} />
      </Tap>
    </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  content: { width: "100%", maxWidth: 620, alignSelf: "center", padding: 20, paddingBottom: 48 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { color: color.accentSoft, fontSize: 11, ...font.mono, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.35)", overflow: "hidden" },
  name: { ...type.title, marginTop: 16 },
  tagline: { ...font.displayMedium, fontSize: 17, lineHeight: 23, color: color.accentSoft, marginTop: 10, marginBottom: 6 },
  body: { ...type.body, marginTop: 12 },
  analogy: { marginTop: 18, padding: 16, paddingTop: 4, borderRadius: radius.card, backgroundColor: "rgba(212,255,63,0.08)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.25)" },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  factRow: { flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 9 },
  factKey: { ...type.small, color: color.inkDim },
  factVal: { color: color.ink, fontSize: 13, ...font.mono, flexShrink: 1, textAlign: "right" },
  record: { ...font.mono, fontSize: 13.5, lineHeight: 20, paddingBottom: 12 },
  tokenRow: { paddingVertical: 9 },
  tokenLabel: { ...font.bodySemi, fontSize: 12, marginBottom: 3 },
  small: { ...type.small },
  outcomes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  outcome: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  dot: { width: 7, height: 7, borderRadius: 4 },
  level: { ...font.bodySemi, fontSize: 12, textTransform: "capitalize" },
  mistakeTitle: { ...font.display, fontSize: 17, lineHeight: 22, color: color.ink, marginTop: 6 },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 10 },
  checkNum: { color: color.accentSoft, ...font.mono, fontSize: 13, width: 16 },
  example: { padding: 14, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.45)", borderWidth: 1, borderColor: color.line },
  exampleCode: { color: color.pass, ...font.mono, fontSize: 12.5, lineHeight: 18 },
  copy: { ...font.bodySemi, fontSize: 12, color: color.accentSoft, marginTop: 8, alignSelf: "flex-end" },
  rfcButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, marginTop: 28, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.4)", backgroundColor: "rgba(212,255,63,0.08)" },
  rfcText: { ...font.bodySemi, fontSize: 15, color: color.accentSoft },
});
