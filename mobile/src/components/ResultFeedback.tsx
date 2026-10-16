import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { alpha, color, font, radius, type } from "../lib/theme";
import type { ScanReport } from "../lib/types";
import { Icon } from "./Icon";
import { PrimaryButton, Tap } from "./ui";

const CHECKS = [
  ["spf", "SPF"],
  ["dkim", "DKIM"],
  ["dmarc", "DMARC"],
  ["mx", "MX"],
  ["score", "Score"],
  ["other", "Something else"],
] as const;

/** "This result looks wrong": which check and an optional note, for us to review (no IP or account kept). */
export function ResultFeedback({ report }: { report: ScanReport }) {
  const [open, setOpen] = useState(false);
  const [check, setCheck] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async () => {
    if (!check) return setErr("Choose what looks wrong.");
    setBusy(true);
    setErr(null);
    try {
      await api.feedback({ domain: report.domain, check, note, score: report.overall.overall_score, grade: report.overall.grade });
      setSent(true);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't send. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) return <Text style={[type.small, s.center]}>Thanks. We’ll check this result for {report.domain}.</Text>;
  if (!open)
    return (
      <Tap onPress={() => setOpen(true)} style={s.link} accessibilityRole="button" accessibilityLabel="Result looks wrong? Tell us">
        <Icon ios="flag" material="flag" size={14} color={color.inkDim} />
        <Text style={s.linkText}>Result looks wrong? Tell us</Text>
      </Tap>
    );
  return (
    <View style={s.card}>
      <Text style={s.title}>What looks wrong?</Text>
      <View style={s.chips} accessibilityRole="radiogroup">
        {CHECKS.map(([id, label]) => (
          <Tap key={id} onPress={() => setCheck(id)} style={[s.chip, check === id && s.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: check === id }}>
            <Text style={[s.chipText, check === id && { color: color.ink }]}>{label}</Text>
          </Tap>
        ))}
      </View>
      <TextInput
        value={note}
        onChangeText={setNote}
        maxLength={500}
        multiline
        textAlignVertical="top"
        placeholder="Optional: what did you expect? e.g. we do publish DKIM under selector s1"
        placeholderTextColor={color.inkDim}
        style={s.input}
        accessibilityLabel="What did you expect?"
      />
      {err && <Text style={s.err}>{err}</Text>}
      <PrimaryButton label="Send" busy={busy} onPress={send} style={{ marginTop: 12 }} />
      <Tap onPress={() => setOpen(false)} style={s.cancel} accessibilityRole="button">
        <Text style={s.linkText}>Cancel</Text>
      </Tap>
      <Text style={[type.caption, { marginTop: 6, textAlign: "center" }]}>We keep the domain, your choice and note. No account, email or IP.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  center: { textAlign: "center", marginTop: 22 },
  link: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", minHeight: 44, paddingHorizontal: 12, marginTop: 14 },
  linkText: { ...font.bodyMedium, fontSize: 13.5, color: color.inkDim },
  card: { marginTop: 22, padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  title: { ...type.heading },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: 12, borderRadius: radius.control, borderWidth: 1, borderColor: color.lineStrong },
  chipOn: { borderColor: alpha(color.accent, 0.6), backgroundColor: alpha(color.accent, 0.15) },
  chipText: { ...font.bodySemi, fontSize: 13.5, color: color.inkMuted },
  input: { minHeight: 84, marginTop: 12, padding: 12, borderRadius: radius.control, backgroundColor: color.deep, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong, color: color.ink, ...font.body, fontSize: 14 },
  err: { ...font.body, fontSize: 13, color: color.fail, marginTop: 8 },
  cancel: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 16, marginTop: 4 },
});
