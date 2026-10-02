import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { color, font, isWeb, radius } from "../lib/theme";
import type { GeneratedRecord, Recommendation, ScanReport } from "../lib/types";
import { Icon } from "./Icon";
import { PrimaryButton, Tap } from "./ui";

/** Everything a developer needs, as one message they can paste from. */
function handoffText(report: ScanReport) {
  const lines = [`Email security fixes for ${report.domain} (MailGuard, score ${report.overall.overall_score}/100)`, ""];
  for (const r of (report.generated_records ?? []).map(prepared)) {
    lines.push(`${r.title} (${r.status === "new" ? "add" : "update"} ${r.type === "FILE" ? "file" : "TXT record"})`);
    lines.push(`Host: ${r.host}`, `Value:`, r.value);
    for (const n of r.notes) lines.push(`Note: ${n}`);
    lines.push("");
  }
  const other = otherSteps(report);
  if (other.length) {
    lines.push("Also:");
    for (const o of other) lines.push(`- ${sentence(o.description)}${o.fix ? ` ${sentence(o.fix)}` : ""}`);
  }
  return lines.join("\n");
}

const VMC_PLACEHOLDER = "YOUR-VMC-CERTIFICATE-URL";

/** BIMI's a= needs the owner's certificate URL; an empty a= must not be pasted as-is. */
function prepared(r: GeneratedRecord): GeneratedRecord {
  if (r.id === "bimi" && /a=\s*;?\s*$/.test(r.value)) {
    return { ...r, value: r.value.replace(/a=\s*;?\s*$/, `a=${VMC_PLACEHOLDER}`), notes: [`Replace ${VMC_PLACEHOLDER} with your VMC or CMC certificate URL (Gmail and Apple Mail require one), or delete a= if you don’t have one, before publishing.`, ...r.notes.filter((n) => !/\ba=/.test(n))] };
  }
  return r;
}

/**
 * Display only (Copy always uses the exact value): non-breaking hyphens so "-all" or
 * "mta-sts" never splits into what looks like a stray dash, and invisible break points
 * before "." and after "@" and "/" inside over-long tokens so they wrap at their joints, not mid-word.
 */
const unbreakable = (v: string) =>
  v
    .split(/(\s+)/)
    // only tokens too long for one line get joint break points; short ones move to the next line whole
    // break before "." (so ".well-known" and ".com" stay whole), after "@", and after a single "/" (never inside "//")
    .map((t) => (t.length > 30 ? t.replace(/(?<=\S)\./g, "\u200b.").replace(/@(?=\S)/g, "@\u200b").replace(/(?<!\/)\/(?![\/\s]|$)/g, "/\u200b") : t))
    .join("")
    .replace(/-/g, "\u2011");

const sentence = (t: string) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

/** Recommendations that no generated record covers (DNSSEC at the registrar, etc.). */
function otherSteps(report: ScanReport): Recommendation[] {
  const covered = new Set((report.generated_records ?? []).map((r) => r.id.replace(/-policy$/, "")));
  const seen = new Set<string>();
  return report.recommendations.filter((r) => {
    if (covered.has(r.source) || seen.has(r.description)) return false;
    seen.add(r.description);
    return true;
  });
}

function Row({ label, value, first }: { label: string; value: string; first?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <Tap
      onPress={async () => {
        await Clipboard.setStringAsync(value);
        if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
      haptic={false}
      style={[s.row, !first && s.rowDivider]}
      accessibilityRole="button"
      accessibilityLabel={`Copy ${label}`}
    >
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.rowValue} selectable>
          {unbreakable(value)}
        </Text>
      </View>
      <View style={s.copy}>
        <Icon ios={copied ? "checkmark" : "doc.on.doc"} material={copied ? "check" : "content_copy"} size={13} color={copied ? color.pass : color.accentSoft} />
        <Text style={[s.copyText, copied && { color: color.pass }]}>{copied ? "Copied" : "Copy"}</Text>
      </View>
    </Tap>
  );
}

function RecordCard({ record }: { record: GeneratedRecord }) {
  const r = prepared(record);
  const isNew = r.status === "new";
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.title}>{r.title}</Text>
        <View style={[s.tag, isNew ? s.tagNew : s.tagUpdate]}>
          <Text style={[s.tagText, { color: isNew ? color.accentSoft : color.warn }]}>{isNew ? (r.type === "FILE" ? "New file" : "New record") : "Update"}</Text>
        </View>
      </View>
      <View style={s.rows}>
        <Row first label={r.type === "FILE" ? "Serve at" : "Host"} value={r.host} />
        <Row label={r.type === "FILE" ? "File contents" : "TXT value"} value={r.value} />
      </View>
      {!!r.current && (
        <Text style={s.current} numberOfLines={2}>
          <Text style={{ color: color.inkDim }}>Replaces: </Text>
          {r.current}
        </Text>
      )}
      {r.notes.map((n, i) => (
        <View key={i} style={s.note}>
          <View style={s.bullet} />
          <Text style={s.noteText}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

export function FixRecords({ report }: { report: ScanReport }) {
  const records = report.generated_records ?? [];
  const other = otherSteps(report);
  if (!records.length && !other.length) return null;
  return (
    <View>
      <Text style={s.lead}>Paste these into your DNS provider, or send them to whoever manages it. Values are generated from your current records.</Text>
      {records.map((r) => (
        <RecordCard key={r.id} record={r} />
      ))}
      {other.length > 0 && (
        <View style={s.card}>
          <Text style={s.title}>Also do</Text>
          {other.map((o, i) => (
            <View key={i} style={[s.note, { marginTop: 10 }]}>
              <View style={s.bullet} />
              <Text style={s.noteText}>
                {sentence(o.description)}
                {o.fix ? <Text style={{ color: color.inkDim }}> {sentence(o.fix)}</Text> : null}
              </Text>
            </View>
          ))}
        </View>
      )}
      <PrimaryButton
        label="Send all to your developer"
        onPress={() => Share.share({ message: handoffText(report), title: `Email security fixes for ${report.domain}` }).catch(() => {})}
        icon={<Icon ios="paperplane.fill" material="send" size={15} color="#fff" />}
        style={{ marginTop: 6 }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  lead: { ...font.body, fontSize: 14, lineHeight: 19, color: color.inkDim, marginBottom: 12 },
  card: { marginBottom: 12, padding: 16, borderRadius: 18, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  title: { ...font.bodySemi, fontSize: 17, color: "#fff" },
  tag: { height: 22, paddingHorizontal: 9, justifyContent: "center", borderRadius: radius.pill, borderWidth: 1 },
  tagNew: { backgroundColor: "rgba(47,107,255,0.14)", borderColor: "rgba(47,107,255,0.5)" },
  tagUpdate: { backgroundColor: "rgba(255,214,10,0.10)", borderColor: "rgba(255,214,10,0.4)" },
  tagText: { ...font.bodySemi, fontSize: 12 },
  rows: { marginHorizontal: -16, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowLabel: { ...font.bodyMedium, fontSize: 12, color: color.inkDim, marginBottom: 4 },
  copy: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 1 },
  copyText: { ...font.bodySemi, fontSize: 12, color: color.accentSoft },
  rowValue: { ...font.mono, fontSize: 12.5, lineHeight: 18, color: "#fff" },
  current: { ...font.mono, fontSize: 11.5, lineHeight: 16, color: color.inkMuted, marginTop: 2, marginBottom: 4 },
  note: { flexDirection: "row", gap: 10, marginTop: 6 },
  bullet: { width: 4, height: 4, borderRadius: 2, backgroundColor: color.accentSoft, marginTop: 8 },
  noteText: { ...font.body, flex: 1, fontSize: 13.5, lineHeight: 19, color: color.inkMuted },
});
