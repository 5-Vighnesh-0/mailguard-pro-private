export type Severity = "critical" | "high" | "medium" | "low";

export interface Issue {
  type: string;
  severity: Severity;
  description: string;
}

export interface AnalyzerResult<A = Record<string, unknown>> {
  exists: boolean;
  raw_record: string;
  analysis: A;
  issues: Issue[];
  score: number;
  max_score: number;
}

export interface SpfMechanism {
  qualifier: string;
  type: string;
  value: string;
  raw: string;
}

export interface SpfTreeNode {
  domain: string;
  via: "root" | "include" | "redirect";
  record: string | null;
  cost: number;
  self_cost: number;
  ips: string[];
  terms: string[];
  children: SpfTreeNode[];
  error: string | null;
}

export interface SpfAnalysis {
  lookup_tree?: SpfTreeNode;
  void_lookups?: number;
  permerror?: boolean;
  effective_all?: string | null;
  record_count?: number;
  mechanisms?: SpfMechanism[];
  lookup_count?: number;
  lookup_limit?: number;
  record_length?: number;
  exceeds_lookup_limit?: boolean;
  error?: string;
}

export interface DkimAnalysis {
  selectors_found?: string[];
  selectors_checked?: number;
  total_records?: number;
  best_key_length?: number;
  any_testing_mode?: boolean;
  strongest_selector?: string;
  key_type?: string;
  hash_algorithms?: string;
  custom_selectors?: string[];
  revoked_selectors?: string[];
  domainkey_zone?: "present" | "absent";
  error?: string;
}

export interface DmarcAnalysis {
  policy?: string;
  subdomain_policy?: string;
  percentage?: number;
  adkim?: string;
  aspf?: string;
  has_reporting?: boolean;
  rua?: string[];
  ruf?: string[];
  policy_domain?: string;
  inherited?: boolean;
  psd?: boolean; // policy comes from a public suffix (RFC 9091), not the owner
  tags?: Record<string, string>;
  error?: string;
}

export interface MxServer {
  priority: number;
  server: string;
  ips: string[];
  reachable: boolean;
}

export interface MxAnalysis {
  mx_servers?: MxServer[];
  null_mx?: boolean;
  server_count?: number;
  redundant?: boolean;
  all_reachable?: boolean;
  error?: string;
}

export interface BlacklistAnalysis {
  servers_checked?: string[];
  ips_checked?: number;
  blacklisted?: unknown[];
  clean?: boolean;
  lists_checked?: string[];
  lists_unavailable?: string[];
  error?: string;
}

export interface GeneratedRecord {
  id: string;
  title: string;
  host: string;
  type: "TXT";
  status: "new" | "update" | "manual";
  value: string;
  strings: string[];
  current: string | null;
  lookups?: number;
  notes: string[];
}

export interface ResolverInfo {
  mode: "system" | "public";
  providers: string[];
  nameservers: string[];
}

export interface ResolverAnswer {
  key?: string;
  provider?: string;
  server: string | null;
  status: "ok" | "no_answer" | "nxdomain" | "timeout" | "error";
  answers: string[];
  ttl: number | null;
  ms: number;
  matches?: boolean | null;
  error?: string;
}

export interface PropagationResult {
  name: string;
  type: string;
  record: string;
  checked_at: number;
  authoritative: ResolverAnswer;
  resolvers: ResolverAnswer[];
  consistent: boolean;
  stale: string[];
}

export interface ComponentScore {
  score: number;
  max_score: number;
  percentage: number;
}

export type ComponentKey = "spf" | "dkim" | "dmarc" | "mx";

export interface Recommendation {
  priority: number;
  source: string;
  issue_type: string;
  severity: Severity;
  description: string;
  fix: string;
  effort: "easy" | "medium" | "hard";
}

export interface RolloutPhase {
  phase: number;
  action: string;
  goal: string;
  /** Evidence required before this phase (tightening waits for rua reports) */
  gate?: string;
}

export interface ScanReport {
  domain: string;
  analysis_time: number;
  scanned_at: number;
  cached: boolean;
  results: {
    spf: AnalyzerResult<SpfAnalysis>;
    dkim: AnalyzerResult<DkimAnalysis>;
    dmarc: AnalyzerResult<DmarcAnalysis>;
    mx: AnalyzerResult<MxAnalysis>;
    /** Unscored health check; absent in reports cached before blocklists returned */
    blacklist?: AnalyzerResult<BlacklistAnalysis>;
  };
  overall: {
    overall_score: number;
    uncapped_score: number;
    max_score: number;
    grade: Grade;
    components: Record<ComponentKey, ComponentScore>;
    breakdown: Record<ComponentKey, { weight: number; earned: number }>;
    caps: { id: string; max: number; reason: string }[];
    capped_by: string | null;
    /** DKIM keys exist under an unknown selector; DKIM is left out of the score */
    dkim_unverified?: boolean;
    /** Components left out of the score: check failed/timed out, or DKIM unverified */
    excluded?: string[];
    /** A check failed even after a retry, so the grade rests on fewer checks */
    incomplete?: boolean;
  };
  recommendations: Recommendation[];
  rollout_plan: RolloutPhase[];
  severity_counts: Record<Severity, number>;
  generated_records: GeneratedRecord[];
  /** Who hosts the zone's DNS (from its nameservers); absent in reports cached before it existed */
  dns_host?: { zone: string; nameservers: string[]; host: { id: string; name: string; dns_url: string } | null };
  resolver: ResolverInfo;
  dkim_selectors: string[];
}

// "?" = a scored check couldn't be completed, so no grade is given
export type Grade = "A" | "B" | "C" | "D" | "F" | "?";

export interface BenchmarkRow {
  domain: string;
  score: number;
  grade: Grade;
  components: Record<ComponentKey, number>;
  spf_exists: boolean;
  spf_lookups: number | null;
  spf_limit: number;
  dmarc_exists: boolean;
  dmarc_policy: string | null;
  dkim_exists: boolean;
  dkim_key_bits: number | null;
  severity_counts: Record<Severity, number>;
  top_issue: string | null;
}

export interface BenchmarkData {
  generated_at: number;
  elapsed_seconds: number;
  domains: BenchmarkRow[];
}

export interface EmailIndicator {
  type: "spam_keyword_subject" | "many_spam_keywords" | "some_spam_keywords" | "url_shortener" | "suspicious_tld" | string;
  severity: Severity;
  keyword?: string;
  count?: number;
  url?: string;
  domain?: string;
}

export interface EmailVerdict {
  parsed: {
    from: string;
    to: string;
    subject: string;
    date: string;
    auth_results: string;
    spf_results: string;
    return_path: string;
    reply_to: string;
    message_id: string;
    received: string[];
    body: string;
    attachments?: { filename: string; content_type: string; size: number }[];
  };
  auth: { spf_pass: boolean; dkim_pass: boolean; dmarc_pass: boolean };
  auth_details: {
    trust: "trusted" | "unverified" | "none";
    authserv_id: string | null;
    spf: string | null;
    dkim: string | null;
    dmarc: string | null;
    arc: string | null;
    forged_headers: number;
  };
  signals: {
    id: string;
    title: string;
    severity: Severity;
    points: number;
    contribution: number;
    detail: string;
    evidence: string;
  }[];
  heuristic: { spam_score: number; indicators: EmailIndicator[] };
  reputation: { status: "trusted" | "unknown" | "freemail"; trust_score: number };
  sender_domain: string;
  spam_score: number;
  verdict: "LIKELY SPAM" | "SUSPICIOUS" | "CAUTION" | "LIKELY GENUINE";
  trust_score: number;
  indicators: EmailIndicator[];
  latency_ms: number;
}

export interface MonitorChange {
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  severity: "critical" | "high" | "medium" | "low";
}

export interface MonitorStatus {
  domain: string;
  email: string;
  confirmed: boolean;
  created_at: number;
  last_checked: number | null;
  last_score: number | null;
  last_grade: Grade | null;
  interval_hours: number;
  events: { at: number; kind: "baseline" | "change" | "error"; summary: string; changes: MonitorChange[] }[];
}

export interface DmarcReportSource {
  source_ip: string;
  count: number;
  spf_aligned_pass: number;
  dkim_aligned_pass: number;
  dmarc_pass: number;
  dmarc_fail: number;
  header_from: string[];
  envelope_from: string[];
  auth_results: {
    dkim: { domain: string | null; result: string | null; selector: string | null }[];
    spf: { domain: string | null; result: string | null }[];
  };
  classification: "pass" | "misaligned" | "yours_unauthenticated" | "unauthenticated";
  explanation: string;
  fix: string | null;
}

export interface DmarcReportSummary {
  metadata: { org_name: string | null; email: string | null; report_id: string | null; begin: number | null; end: number | null };
  policy: { domain: string | null; adkim: string | null; aspf: string | null; p: string | null; sp: string | null; pct: number | null };
  total_messages: number;
  dmarc_pass: number;
  dmarc_pass_rate: number;
  failing_sources: number;
  sources: DmarcReportSource[];
  /** blocked: likely legitimate (misaligned) sources p=reject would block; spoofing_stopped: unauthenticated ones it is meant to stop */
  readiness: { ready: boolean; blocked: string[]; spoofing_stopped: string[]; summary: string };
}

/** A sending IP totalled over the verdict window (report_verdict.py) */
export interface InboxSource {
  source_ip: string;
  count: number;
  dmarc_pass: number;
  fail: number;
  receivers: string[];
  sender: { name: string | null; host: string | null; how: "reverse DNS" | "DKIM" | null };
  fix?: string;
}

export interface ReportInbox {
  domain: string;
  address: string;
  created_at: number;
  dmarc_record: string | null;
  suggested_record: string;
  receiving: boolean;
  verdict: {
    step: "wait" | "fix" | "quarantine" | "reject" | "done";
    message: string;
    as_of: number;
    window_days: number;
    covered_days: number;
    reports: number;
    receivers: string[];
    total: number;
    passed: number;
    pass_rate: number | null;
    legit_pass_rate: number | null;
    policy: string | null;
    timeline: { date: string; passed: number; failed: number }[];
    yours_failing: InboxSource[];
    spoofing: InboxSource[];
    passing: InboxSource[];
  };
}
