export type Stage = "research" | "review" | "fix";
export interface History {
  version: 1;
  records: Array<{
    id: string;
    task: string;
    base: string;
    sources: Record<string, string>;
    proposal: string;
    outcome: { source: string; finding: string; patch: string; reason: string };
  }>;
}
export interface Suite {
  revision: string;
  include: string[];
}
export interface Key {
  id: string;
  stage: Stage;
  visibility: string;
}
export interface Requests {
  revision: string;
  snapshot: string;
  requests: Array<
    Key & {
      input: {
        task: string;
        base: string;
        sources: Record<string, string>;
        proposal?: string;
      };
    }
  >;
}
export interface Arm {
  config: string;
  snapshot: string;
  usage: "unknown" | "synthetic" | "reported";
  results: Array<
    Key & { value: string | null; usd?: number | null; error?: boolean }
  >;
}
