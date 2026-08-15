import type { AccountIdentity } from "../api/client.js";

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type Confidence = "high" | "medium" | "low";

export interface Finding {
  id: string;
  verdict: "confirmed" | "unconfirmed";
  severity: Severity;
  title: string;
  evidence: Record<string, unknown>;
  consequence: string;
  nextVerification?: string;
}

export interface Recommendation {
  id: string;
  action: string;
  direction: "increase" | "decrease" | "pause-review" | "add-negative-review" | "fix" | "observe";
  confidence: Confidence;
  evidence: Record<string, unknown>;
  rationale: string;
  missingFacts: string[];
  requiresApproval: true;
}

export interface SourceMetadata {
  profile: string;
  apiVersion: string;
  authProvider: string;
  principal: string;
  principalVerification: string;
  managerCustomerId?: string;
  customer: AccountIdentity;
  dateRange?: { start: string; end: string };
  requestIds: string[];
  queryDigests: string[];
}

export interface EvidenceEnvelope<T> {
  schemaVersion: "1.0";
  generatedAt: string;
  command: string;
  readOnly: true;
  source: SourceMetadata;
  data: T;
  findings: Finding[];
  recommendations: Recommendation[];
  warnings: string[];
}
