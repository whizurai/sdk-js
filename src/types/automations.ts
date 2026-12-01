/**
 * Automations — when an outcome run finishes, start an outcome, capability or workflow with its results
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
  | { kind: 'outcome_run'; runId: string; output?: string };

/** Where one input of the started run comes from. Types are kept; `json_text` hands an object to a text input. */
export type AutomationMapping =
  | { from: 'constant'; value: unknown }
  | { from: 'output'; output: string; path?: string; format?: 'value' | 'json_text' }
  | { from: 'run'; field: 'id' | 'outcome' | 'version' }
  | { from: 'error'; field: 'code' | 'message' }
  /** Only for `asset.saved`. */
  | { from: 'asset'; field: 'id' | 'type' | 'url' | 'filename' };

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
  /** `inputs` and `open` are present when one target was asked for. `open` declares no inputs, so any name is accepted. */
  versions: Array<{ version: string; open?: boolean; inputs?: AutomationTargetInput[]; outputs?: Array<{ key: string; label: string }> }>;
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

export type AutomationEvent = 'run.succeeded' | 'run.failed' | 'asset.saved';

export interface AutomationIssue {
  field: string;
  code: string;
  message: string;
}

export interface CreateAutomationInput {
  name: string;
  /** Default `run.succeeded`; `asset.saved` for a saved asset. */
  event?: AutomationEvent;
  /** An outcome, capability or workflow; one exact run is a one-shot. */
  source: Exclude<AutomationSource, { kind: 'outcome_run' }>;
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
  source: Extract<AutomationSource, { kind: 'outcome_run' }>;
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
