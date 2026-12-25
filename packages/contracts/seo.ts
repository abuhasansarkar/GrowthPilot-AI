export type Finding = {
  id: string;
  page: string;
  rule: string;
  evidence: string;
  impact: string;
  action: string;
  related: string;
  ignored: boolean;
  unknown: boolean;
};
export type Report = {
  version: string;
  competitors: string[];
  at: string;
  issues: Finding[];
  history: (Finding & { resolved: string })[];
  topics: { query: string; source: string }[];
  checks: { url: string; result: string }[];
};
