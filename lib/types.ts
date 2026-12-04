export type ServiceNode = {
  id: string;
  label: string;
  service: string;
  icon: string | null;
};

export type Connection = { from: string; to: string; label?: string };

export type Analysis = {
  isArchitecture: boolean;
  reason?: string;
  title: string;
  summary: string;
  services: ServiceNode[];
  connections: Connection[];
};

export type Severity = "high" | "medium" | "low";

export type Finding = {
  pillar: string;
  severity: Severity;
  title: string;
  detail: string;
};

export type CostItem = { service: string; usd: number; note: string };

export type Cost = {
  monthlyTotalUsd: number;
  assumptions: string;
  items: CostItem[];
};

export type Attempt = { attempt: number; ok: boolean; error?: string };

export type Validation = {
  /** valid: CloudFormation accepted it. invalid: still rejected after all repair rounds. unavailable: the check itself could not run. */
  status: "valid" | "invalid" | "unavailable";
  attempts: Attempt[];
  capabilities: string[];
  parameters: string[];
  note?: string;
};

export type Result = {
  analysis: Analysis;
  template: string;
  critique: Finding[];
  cost: Cost | null;
  validation: Validation;
  model: string;
  ms: number;
};

export type Stage = "read" | "draft" | "review" | "validate" | "done";

export type StreamEvent =
  | { type: "stage"; stage: Stage }
  | { type: "analysis"; analysis: Analysis }
  | { type: "template"; text: string }
  | { type: "attempt"; attempt: Attempt }
  | { type: "repairing"; round: number }
  | { type: "result"; result: Result }
  | { type: "error"; message: string };
