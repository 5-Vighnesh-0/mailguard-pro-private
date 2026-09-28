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

export interface MtastsAnalysis {
  mtasts_enabled?: boolean;
  policy_id?: string;
  mode?: "enforce" | "testing" | "none" | null;
  mx_patterns?: string[];
  mx_hosts?: string[];
  mx_uncovered?: string[];
  max_age?: number | null;
  policy?: string;
}

export interface GeneratedRecord {
  id: string;
  title: string;
  host: string;
  type: "TXT" | "FILE";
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

export type ComponentKey = "spf" | "dkim" | "dmarc" | "mx" | "dnssec" | "tlsrpt" | "bimi" | "mtasts";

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
    dnssec: AnalyzerResult<{ dnssec_enabled?: boolean; validation?: "secure" | "insecure" | "bogus" | "error"; validator?: string | null; dnskey_count?: number; error?: string }>;
    dane: AnalyzerResult<{ hosts: { host: string; tlsa: string[]; validated: boolean; status: string }[]; error?: string }>;
    tlsrpt: AnalyzerResult<{ tlsrpt_enabled?: boolean; error?: string }>;
    bimi: AnalyzerResult<{ bimi_enabled?: boolean; error?: string }>;
    blacklist: AnalyzerResult<BlacklistAnalysis>;
    /** Absent in reports cached before the PTR check existed */
    ptr?: AnalyzerResult<{ hosts: { host: string; ip: string; ptr: string | null; status: "match" | "mismatch" | "missing" }[]; error?: string }>;
    mtasts: AnalyzerResult<MtastsAnalysis>;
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
  resolver: ResolverInfo;
  dkim_selectors: string[];
}

export type Grade = "A" | "B" | "C" | "D" | "F";

export interface BenchmarkRow {
  domain: string;
  score: number;
  grade: Grade;
  components: Record<ComponentKey, number>;
  spf_exists: boolean;
  spf_lookups: number | null;
  spf_limit: number;
  dane?: boolean;
  dnssec_validated?: boolean;
  dmarc_exists: boolean;
  dmarc_policy: string | null;
  dkim_exists: boolean;
  dkim_key_bits: number | null;
  dnssec: boolean;
  tlsrpt: boolean;
  bimi: boolean;
  mtasts_mode: string | null;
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
