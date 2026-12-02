/**
 * Automations — when a run finishes, a step succeeds, a schedule comes round or a primitive is created,
 * start an outcome, capability or workflow with its results
 * (whizai-platform docs/automations.md, /v1/automations). Unknown settings are
 * refused by the platform, never ignored.
 */

/** What starts an automation. `version` is a published version or `any`; it is always stated. */
export type AutomationSource =
  | { kind: 'outcome'; outcomeId: string; version: string; output?: string }
  /** Slugs. `output` is a key of the run's result, one its workflow declares. */
  | { kind: 'capability'; capability: string; version: string; output?: string }
  | { kind: 'workflow'; workflow: string; version: string; output?: string }
  /** A result of this outcome saved to Assets. Its event is `asset.saved`. */
  | { kind: 'saved_asset'; outcomeId: string; version: string; output?: string; type?: 'text' | 'json' | 'image' | 'video' | 'audio' | 'file' }
  /** A step of this outcome, capability or workflow (by `target`: outcome id or slug) that succeeded. Its event is `step.succeeded`. */
  | { kind: 'step'; producer: 'outcome' | 'capability' | 'workflow'; target: string; version: string; step: string; output?: string }
  /** Five-field cron on `timezone`'s wall clock (IANA, always stated). Its event is `schedule.fired`. */
  | { kind: 'schedule'; cron: string; timezone: string; missed: 'skip' | 'run_once' }
  /** A primitive created in this app. Name a `type`, a `slug`, or both. Its event is `primitive.created`. */
  | { kind: 'primitive'; type?: AutomationPrimitiveType; slug?: string; status?: 'draft' | 'active' }
  /** One exact run: used once, by a one-shot. */
  | { kind: 'outcome_run'; runId: string; output?: string }
  | { kind: 'capability_run'; runId: string; output?: string }
  | { kind: 'workflow_run'; runId: string; output?: string };

export type AutomationPrimitiveType =
  | 'dataset'
  | 'prompt_preset'
  | 'style'
  | 'policy'
  | 'embedding_collection'
  | 'agent_definition'
  | 'intent_signal'
  | 'artifact'
  | 'capability_template';

/** A source naming one exact run. */
export type AutomationOneRunSource = Extract<AutomationSource, { kind: 'outcome_run' | 'capability_run' | 'workflow_run' }>;

/** Where one input of the started run comes from. Types are kept; `json_text` hands an object to a text input. */
export type AutomationMapping =
  | { from: 'constant'; value: unknown }
  | { from: 'output'; output: string; path?: string; format?: 'value' | 'json_text' }
  | { from: 'run'; field: 'id' | 'outcome' | 'version' }
  | { from: 'error'; field: 'code' | 'message' }
  /** Only for `asset.saved`. */
  | { from: 'asset'; field: 'id' | 'type' | 'url' | 'filename' }
  /** Only for `primitive.created`. The primitive's payload is the output `payload`. */
  | { from: 'primitive'; field: 'id' | 'slug' | 'type' | 'version' | 'name' }
  /** Only for a schedule: the slot as an ISO instant, or YYYY-MM-DD on its time zone's calendar. */
  | { from: 'schedule'; field: 'time' | 'date' };

/** What it runs. `version` is a published version or `latest`. */
export type AutomationAction =
  | {
      type: 'run_outcome';
      outcomeId: string;
      version: string;
      executionPolicy?: 'automatic' | 'review';
      inputs: Record<string, AutomationMapping>;
    }
  /** `capability` is a slug: the organization's own or a platform one. */
  | { type: 'run_capability'; capability: string; version: string; inputs: Record<string, AutomationMapping> }
  /** `workflow` is a slug: this app's own or a platform one. */
  | { type: 'run_workflow'; workflow: string; version: string; inputs: Record<string, AutomationMapping> };

export interface AutomationTargetInput {
  key: string;
  label: string;
  required: boolean;
  type: string | null;
  control: string | null;
  options: unknown[] | null;
}

/** A capability or workflow an app may run, newest version first. */
export interface AutomationTarget {
  slug: string;
  name: string;
  /** Not a platform one. */
  own: boolean;
  /**
   * `inputs`, `open`, `outputs`, `steps` and `reviewable` are present when one target was asked for.
   * `open` declares no inputs, so any name is accepted. `steps` are in order: what a `step` source names.
   */
  versions: Array<{
    version: string;
    reviewable?: boolean;
    open?: boolean;
    inputs?: AutomationTargetInput[];
    outputs?: Array<{ key: string; label: string }>;
    steps?: Array<{ id: string; label: string }>;
  }>;
}

/** What an automation started. */
export interface AutomationChildRun {
  kind: 'outcome_run' | 'capability_run' | 'workflow_run';
  id: string;
  /** Slug of the outcome, capability or workflow. */
  name: string;
  /** Outcome runs only. */
  outcome?: string;
  /** The run page of a capability or workflow run. */
  workflowRunId?: string | null;
  status: string;
  acuConsumed: number | null;
  review: boolean;
}

export type AutomationEvent = 'run.succeeded' | 'run.failed' | 'asset.saved' | 'step.succeeded' | 'schedule.fired' | 'primitive.created';

export interface AutomationIssue {
  field: string;
  code: string;
  message: string;
}

export interface CreateAutomationInput {
  name: string;
  /** Default `run.succeeded`; `asset.saved`, `step.succeeded`, `schedule.fired` or `primitive.created` for those sources. */
  event?: AutomationEvent;
  /** One exact run is a one-shot, not a rule. */
  source: Exclude<AutomationSource, AutomationOneRunSource>;
  action: AutomationAction;
  enabled?: boolean;
  /** Optional limit inside the app's budget, ACU per UTC day. */
  dailyLimitAcu?: number | null;
}

export interface AutomationOneShotInput {
  name: string;
  /** Wait for success, use a finished run now, or act on failure. */
  mode: 'when_succeeds' | 'use_results' | 'on_failure';
  /** The same id is the same execution; a new id is a deliberate new one. */
  clientRequestId: string;
  source: AutomationOneRunSource;
  action: AutomationAction;
  dailyLimitAcu?: number | null;
}

export interface Automation {
  id: string;
  appId: string;
  name: string;
  enabled: boolean;
  revision: number;
  event: AutomationEvent;
  source: AutomationSource;
  action: AutomationAction;
  dailyLimitAcu: number | null;
  oneShot: boolean;
  completedAt: string | null;
  fireCount: number;
  /** A schedule's next slot; null otherwise. */
  nextRunAt: string | null;
}

export interface AutomationExecution {
  id: string;
  automationId: string;
  automationName?: string;
  automationRevision: number | null;
  sourceEventId: string | null;
  /** `workflowRunId` is the run page of a capability or workflow run. */
  source: { kind: string; id: string; workflowRunId?: string | null };
  action: AutomationAction;
  input: Record<string, unknown> | null;
  /** `started` means a run exists; `blocked` waits for a person. */
  status: 'pending' | 'started' | 'blocked' | 'failed' | 'not_fired';
  reasonCode: string | null;
  reason: string | null;
  attempts: number;
  depth: number;
  rootId: string | null;
  reservedAcu: number | null;
  childRun: AutomationChildRun | null;
  createdAt: string;
  startedAt: string | null;
}

/** What a capability or workflow run page can be used as (`GET /v1/automations/run-source/:runId`). */
export interface AutomationRunSource {
  source: { kind: 'capability_run' | 'workflow_run'; runId: string };
  status: string;
  /** Keys of the run's outputs. */
  outputs: string[];
}

export interface AutomationBudget {
  appId: string;
  /** Null until the app's budget is set; automations need one. */
  dailyLimitAcu: number | null;
  usedAcuToday: number;
  resetsAt: string;
}

export interface AutomationTestResult {
  matched: boolean;
  checks: Array<{ check: string; expected: string; actual: string; ok: boolean }>;
  input: Record<string, unknown> | null;
  issues: AutomationIssue[];
}
