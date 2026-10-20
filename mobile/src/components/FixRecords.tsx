import * as Clipboard from "expo-clipboard";
import { track } from "../lib/usage";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Linking, Share, StyleSheet, Text, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { guideFor, nameFieldValue } from "../lib/dnsHosts";
import { color, font, isWeb, radius } from "../lib/theme";
import type { GeneratedRecord, Recommendation, ScanReport } from "../lib/types";
import { Icon } from "./Icon";
import { PrimaryButton, SecondaryButton, Tap } from "./ui";

/** Everything a developer needs, as one message they can paste from. */
function handoffText(report: ScanReport) {
  const lines = [`Email security fixes for ${report.domain} (MailGuard, score ${report.overall.overall_score}/100)`, ""];
  for (const r of (report.generated_records ?? [])) {
    lines.push(`${r.title} (${r.status === "new" ? "add" : "update"} TXT record)`);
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
        track("record_copied");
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

type DnsHost = ScanReport["dns_host"];

/** Providers reformat TXT values (spacing, case, a trailing ;), so compare a canonical form */
const canon = (v: string) => v.replace(/^"|"$/g, "").replace(/\s+/g, "").replace(/;$/, "").toLowerCase();

/** "Fixed ✓": ask the domain's own DNS server whether the suggested record is now published */
function CheckLive({ record, domain }: { record: GeneratedRecord; domain: string }) {
  const [state, setState] = useState<{ busy: boolean; text?: string; ok?: boolean }>({ busy: false });
  if (record.id !== "spf" && record.id !== "dmarc") return null;
  const target = record.id === "dmarc" ? record.host.replace(/^_dmarc\./, "") : domain;
  const check = async () => {
    setState({ busy: true });
    try {
      const r = await api.propagation(target, record.id);
      const want = canon(record.value);
      const live = r.authoritative.answers.some((a) => canon(a) === want);
      const seen = r.resolvers.filter((x) => x.answers.some((a) => canon(a) === want)).length;
      const now = r.authoritative.answers[0];
      setState({
        busy: false,
        ok: live,
        text: live
          ? `Fixed: your DNS server publishes it. ${seen} of ${r.resolvers.length} public resolvers see it already. Rescan to update your score.`
          : `Not live yet. ${now ? `Your DNS server still answers: ${now.length > 110 ? `${now.slice(0, 110)}…` : now}` : "Your DNS server has no such record yet."} Some hosts take a few minutes.`,
      });
    } catch (e) {
      setState({ busy: false, ok: false, text: e instanceof ApiError ? e.message : "Check failed. Try again in a moment." });
    }
  };
  return (
    <View style={{ marginTop: 10 }}>
      <SecondaryButton label={state.busy ? "Checking…" : "Check if it's live"} onPress={state.busy ? () => {} : check} />
      {!!state.text && (
        <Text accessibilityLiveRegion="polite" style={[s.noteText, { marginTop: 8, color: state.ok ? color.pass : color.inkMuted }]}>
          {state.text}
        </Text>
      )}
    </View>
  );
}

/** "Your DNS is at Cloudflare": the host's own steps and a link to its DNS page */
function HostGuide({ dnsHost }: { dnsHost: NonNullable<DnsHost> }) {
  const host = dnsHost.host;
  const guide = guideFor(host?.id);
  return (
    <View style={s.card}>
      <Text style={s.title}>{host ? `Your DNS is at ${host.name}` : "Where to publish these"}</Text>
      {guide.steps.map((step, i) => (
        <View key={i} style={[s.note, { marginTop: 8 }]}>
          <Text style={[s.noteText, { flex: 0, width: 16, color: color.inkDim }]}>{i + 1}.</Text>
          <Text style={s.noteText}>{step}</Text>
        </View>
      ))}
      {host && <SecondaryButton label={`Open ${host.name}`} onPress={() => Linking.openURL(host.dns_url).catch(() => {})} style={{ marginTop: 12 }} />}
    </View>
  );
}

function RecordCard({ record, domain, dnsHost }: { record: GeneratedRecord; domain: string; dnsHost: DnsHost }) {
  const r = record;
  const isNew = r.status === "new";
  const guide = guideFor(dnsHost?.host?.id);
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.title}>{r.title}</Text>
        <View style={[s.tag, isNew ? s.tagNew : s.tagUpdate]}>
          <Text style={[s.tagText, { color: isNew ? color.accentSoft : color.warn }]}>{isNew ? "New record" : "Update"}</Text>
        </View>
      </View>
      <View style={s.rows}>
        <Row first label="Host" value={r.host} />
        {dnsHost && <Row label={`${guide.nameField} box`} value={nameFieldValue(r.host, domain, dnsHost.zone, guide)} />}
        <Row label="TXT value" value={r.value} />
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
      <CheckLive record={r} domain={domain} />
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
      {records.length > 0 && report.dns_host && <HostGuide dnsHost={report.dns_host} />}
      {records.map((r) => (
        <RecordCard key={r.id} record={r} domain={report.domain} dnsHost={report.dns_host} />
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
        style={{ marginTop: 6 }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  lead: { ...font.body, fontSize: 14, lineHeight: 19, color: color.inkDim, marginBottom: 12 },
  card: { marginBottom: 12, padding: 16, borderRadius: 18, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  title: { ...font.bodySemi, fontSize: 17, color: color.ink },
  tag: { height: 22, paddingHorizontal: 9, justifyContent: "center", borderRadius: radius.pill, borderWidth: 1 },
  tagNew: { backgroundColor: "rgba(212,255,63,0.14)", borderColor: "rgba(212,255,63,0.5)" },
  tagUpdate: { backgroundColor: "rgba(251,191,36,0.10)", borderColor: "rgba(251,191,36,0.4)" },
  tagText: { ...font.bodySemi, fontSize: 12 },
  rows: { marginHorizontal: -16, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowLabel: { ...font.bodyMedium, fontSize: 12, color: color.inkDim, marginBottom: 4 },
  copy: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 1 },
  copyText: { ...font.bodySemi, fontSize: 12, color: color.accentSoft },
  rowValue: { ...font.mono, fontSize: 12.5, lineHeight: 18, color: color.ink },
  current: { ...font.mono, fontSize: 11.5, lineHeight: 16, color: color.inkMuted, marginTop: 2, marginBottom: 4 },
  note: { flexDirection: "row", gap: 10, marginTop: 6 },
  bullet: { width: 4, height: 4, borderRadius: 2, backgroundColor: color.accentSoft, marginTop: 8 },
  noteText: { ...font.body, flex: 1, fontSize: 13.5, lineHeight: 19, color: color.inkMuted },
});
