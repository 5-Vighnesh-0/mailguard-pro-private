// API shapes come straight from the website (frontend/src/lib/types.ts) so a
// backend change only needs updating in one place. Type-only: nothing from
// outside mobile/ is bundled by this file.
export type {
  ComponentKey,
  EmailVerdict,
  GeneratedRecord,
  PropagationResult,
  Recommendation,
  ScanReport,
  Severity,
} from "../../../frontend/src/lib/types";

export interface HistoryPoint {
  scanned_at: number;
  score: number;
  grade: string;
}
