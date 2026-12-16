/**
 * Outcome runs — run a published outcome by slug, poll it, read its assets.
 *
 *   POST /v1/outcomes/{slug}/runs        → RunOutcomeResponse (202 new, 200 idempotent replay)
 *   POST /v1/outcomes/{slug}/quote       → QuoteOutcomeResponse (what a run would hold; starts nothing)
 *   GET  /v1/outcomes/runs/{id}          → GetOutcomeRunResponse
 *   GET  /v1/outcomes/runs/{id}/assets   → OutcomeRunAssetsResponse
 *   GET  /v1/outcomes/{slug}/runs        → ListOutcomeRunsResponse
 *
 * Interactive item runs (an outcome with `outputDefaults.interactive`; platform doc
 * whizai-platform docs/interactive-outcome-runs.md):
 *
 *   GET  /v1/outcomes/runs/{id}/workspace                       → InteractiveWorkspace
 *   POST /v1/outcomes/runs/{id}/commands                        → InteractiveCommandResponse (202 applied, 200 replay)
 *   GET  /v1/outcomes/runs/{id}/invocations/{invocationId}      → InteractiveInvocationDetail
 *   GET  /v1/outcomes/runs/{id}/events                          → OutcomeRunEventsResponse
 *   POST /v1/outcomes/runs/{id}/revisions                       → OutcomeRunRevisionResponse (201 new, 200 already open)
 *
 * Mirrors `@whizurai/types/outcomes` 1.29.0, whizai-platform
 * apps/api-gateway/src/routes/v1/outcomes.ts and the
 * `OutcomeRun*` schemas in docs/api/openapi.yaml.
 */

/** Prisma `OutcomeRunStatus`. Nothing sets `CANCELLED` today; it is terminal if it appears. */
export type OutcomeRunStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

/** Statuses at which an outcome run is finished and will not change further. */
export const TERMINAL_OUTCOME_RUN_STATUSES: readonly OutcomeRunStatus[] = [
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
];

/** Body of `POST /v1/outcomes/{slug}/runs`. */
export interface RunOutcomeRequest {
  /** Keyed by the outcome's unlocked `fieldKey`s. */
  inputs: Record<string, unknown>;
  /**
   * The app the run belongs to (id or public appId); it decides per-app policy such as the
   * image provider pin. An app-bound key always runs as its own app (another one: 403
   * APP_MISMATCH); a named app must be the caller's (else 404 APP_NOT_FOUND). Defaults to the
   * API key's app.
   */
  appId?: string;
  /** Variant slug; omitted runs the default variant. */
  variant?: string;
  /**
   * An exact published version label, such as `v3`; omitted runs the latest published
   * version. A version that was never published is 404 OUTCOME_VERSION_NOT_FOUND.
   */
  outcomeVersion?: string;
  /** 1–255 chars. The same key with the same inputs replays the run (200); with other inputs, 409 IDEMPOTENCY_CONFLICT. */
  idempotencyKey?: string;
  customerId?: string;
  /**
   * `review` (Review as you go) authorizes only the first operation; every later invocation
   * needs a command (`POST /v1/outcomes/runs/{id}/commands`). Omitted or `automatic`: all work
   * runs within the reservation.
   */
  executionPolicy?: OutcomeExecutionPolicy;
}

/** How much of a run is authorized up front. */
export type OutcomeExecutionPolicy = 'automatic' | 'review';

/** `outcomeRun` of the create response. */
export interface OutcomeRunHandle {
  id: string;
  status: OutcomeRunStatus;
  outcomeSlug: string;
  outcomeVersion: string;
  variantSlug: string | null;
  estimatedACU: number | null;
  /** ISO-8601. */
  startedAt: string;
  /** Relative path to poll, `/v1/outcomes/runs/{id}`. */
  statusUrl: string;
}

export interface RunOutcomeResponse {
  outcomeRun: OutcomeRunHandle;
}

/**
 * Body of `POST /v1/outcomes/{slug}/quote` (optional). Inputs may be incomplete: an unset
 * input is priced at its default.
 */
export interface QuoteOutcomeRequest {
  /** The app the run would belong to, as for a run. */
  appId?: string;
  /** Variant slug; omitted quotes the default variant. */
  variant?: string;
  /** An exact published version label, such as `v3`; omitted quotes the latest published version. */
  outcomeVersion?: string;
  /** Keyed by the outcome's unlocked `fieldKey`s; may be incomplete. */
  inputs?: Record<string, unknown>;
}

/** Where a quote's `estimatedACU` comes from. `unquoted` cannot be priced, so cannot start. */
export type OutcomeQuoteSource = 'declared' | 'quoted' | 'free' | 'unquoted';

/**
 * Why a quoted run would not start now: `INSUFFICIENT_BALANCE`, `BILLING_NOT_PROVISIONED`,
 * `QUOTE_UNAVAILABLE`, or a tester-allowance code (`MODEL_NOT_ALLOWED`,
 * `TESTER_PROVIDER_BUDGET_EXHAUSTED`, `TESTER_LOCAL_IMAGES_EXHAUSTED`, `TESTER_CONCURRENCY_LIMIT`).
 */
export interface OutcomeQuoteRefusal {
  code: string;
  message: string;
}

/**
 * What a run with these inputs would hold from the balance, and whether it would start now.
 * Same pricing and admission checks as `POST /v1/outcomes/{slug}/runs`; nothing is started.
 * The run is charged only what it uses; the hold is released when it ends.
 */
export interface OutcomeRunQuote {
  /** The published version that was priced: the one asked for, or the latest. */
  outcomeVersion: string;
  /** What the run would hold, in ACU (one credit is one ACU). */
  estimatedACU: number;
  source: OutcomeQuoteSource;
  /** The organization runs without a balance limit. */
  unlimited: boolean;
  /** Spendable balance after what runs in flight hold; null when unlimited or unfunded. */
  availableACU: number | null;
  canStart: boolean;
  /** Set when `canStart` is false (still a 200). */
  refusal: OutcomeQuoteRefusal | null;
}

export interface QuoteOutcomeResponse {
  quote: OutcomeRunQuote;
}

/** Query of `GET /v1/outcomes`. */
export interface ListOutcomesQuery {
  /** `own` (default): the caller's organization's outcomes. `marketplace`: any organization's, one per slug. */
  scope?: 'own' | 'marketplace';
  /** Case-insensitive match on name, tagline and description. */
  search?: string;
  /** Applies to `scope: 'own'` only. */
  visibility?: OutcomeVisibility;
  /** 1–100, default 20. */
  limit?: number;
  /** `nextCursor` of the previous page. */
  cursor?: string;
}

export type OutcomeVisibility = 'private' | 'unlisted' | 'marketplace';

/** One published outcome, as `GET /v1/outcomes` lists it. */
export interface OutcomeSummary {
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  category: string | null;
  tags: string[];
  visibility: OutcomeVisibility;
  /** True when the caller's organization published it. */
  owned: boolean;
  /** The newest published version label. A run without `outcomeVersion` uses it. */
  latestVersion: string | null;
  publishedAt: string | null;
  /** The author's estimate. Ask for a quote for the price of a specific run. */
  estimatedACU: number | null;
}

export interface ListOutcomesResponse {
  outcomes: OutcomeSummary[];
  nextCursor: string | null;
}

/** One input a caller supplies, keyed by `fieldKey` in the run's `inputs`. */
export interface OutcomeInputField {
  fieldKey: string;
  label?: string;
  type?: string;
  required?: boolean;
  [key: string]: unknown;
}

/** What a run of an outcome asks of its caller. */
export interface OutcomeInputs {
  fields: OutcomeInputField[];
  /** Inputs already decided, by an earlier step (`upstream`) or by the author (`configured`). */
  satisfied: Array<{ field: string; source: 'upstream' | 'configured'; value?: unknown }>;
  /** The values the author fixed, keyed by field. */
  executionValues: Record<string, unknown>;
}

/** `outcome` of `GET /v1/outcomes/{slug}` and `GET /v1/outcomes/{slug}/versions/{version}`. */
export interface OutcomeDetail extends OutcomeSummary {
  /** The version this description is of. */
  version: string;
  longDescription: string | null;
  estimatedDuration: number | null;
  inputs: OutcomeInputs;
  /** What a successful run returns, keyed as in the run's `result`. Empty when the author declared none. */
  results: Array<{ key: string; label: string }>;
  variants: Array<{ slug: string }>;
}

export interface GetOutcomeResponse {
  outcome: OutcomeDetail;
}

/** One row of `GET /v1/outcomes/{slug}/versions` (newest first). */
export interface OutcomeVersionSummary {
  version: string;
  publishedAt: string;
  /** Present only for the organization that published the outcome. */
  publishedById?: string | null;
}

export interface ListOutcomeVersionsResponse {
  versions: OutcomeVersionSummary[];
}

// ---------------------------------------------------------------------------
// Outcome drafts (POST|GET /v1/outcome-drafts, GET|PATCH|DELETE /v1/outcome-drafts/{id},
// POST /v1/outcome-drafts/{id}/validate|publish, POST /v1/outcomes/{slug}/drafts)
//
// Mirrors whizai-platform packages/capabilities/src/outcome-composition.ts
// (`OutcomeComposition`) and apps/api-gateway/src/services/outcomes/authoring.ts.
// ---------------------------------------------------------------------------

/** Where one step input gets its value. */
export type OutcomeBindingSource =
  /** A field the caller of a run fills in. */
  | { kind: 'creator'; fieldKey: string }
  /** An earlier step's output. `joinWith` joins a list when it reaches a text input. */
  | { kind: 'step'; stepId: string; outputKey: string; joinWith?: string }
  /** A constant chosen by the author. */
  | { kind: 'fixed'; value: unknown }
  /** Text with `{{field}}` and `{{step.output}}` references. */
  | { kind: 'template'; template: string };

/** One step: a capability and a source for each input it takes. */
export interface OutcomeCompositionStep {
  /** Stable id that other steps and results refer to. */
  id: string;
  /** A capability id or slug. */
  capabilityId: string;
  capabilityVersion?: string;
  label?: string;
  /** Input key to its source. An input with no source is left out. */
  bindings?: Record<string, OutcomeBindingSource>;
}

/** A field the caller of a run fills in. */
export interface OutcomeCompositionField {
  fieldKey: string;
  label: string;
  description?: string;
  uiControl: string;
  /** The kind of value the field holds. A run's input is checked against it. */
  type?: 'string' | 'number' | 'boolean' | 'array' | 'object';
  /** JSON-Schema-style limits on the value (`enum`, `maxLength`, `minimum`, ...), checked when a run is requested. */
  validation?: Record<string, unknown>;
  /** Declared intake and rendering hints, for example `acceptedMimeTypes` on a file field. */
  semanticHints?: Record<string, unknown>;
  options?: string[];
  required: boolean;
  default?: unknown;
  placeholder?: string;
  sectionId?: string;
}

/** One thing a run returns, and the step output it comes from. */
export interface OutcomeCompositionResult {
  /** Key in a run's `result`. */
  key: string;
  label: string;
  stepId: string;
  outputKey: string;
  preserveCollection?: boolean;
  saveToAssets?: boolean;
}

/** The authored form of an outcome. Steps run in order; a step may only refer to earlier steps. */
export interface OutcomeComposition {
  steps: OutcomeCompositionStep[];
  fields?: OutcomeCompositionField[];
  results?: OutcomeCompositionResult[];
}

/** What a draft carries besides its composition. Visibility is not set here; a new outcome is private. */
export interface OutcomeDraftMetadata {
  tagline?: string | null;
  description?: string | null;
  longDescription?: string | null;
  category?: string | null;
  tags?: string[];
}

/** Body of `POST /v1/outcome-drafts`. */
export interface CreateOutcomeDraftRequest {
  name: string;
  /** Lowercase letters, digits and single hyphens. Made from the name when omitted. */
  slug?: string;
  composition: OutcomeComposition;
  metadata?: OutcomeDraftMetadata;
}

/** Body of `PATCH /v1/outcome-drafts/{id}`. */
export interface UpdateOutcomeDraftRequest {
  /** The `revision` last read. A stale one is 409 `REVISION_CONFLICT` and writes nothing. */
  expectedRevision: number;
  name?: string;
  composition?: OutcomeComposition;
  metadata?: OutcomeDraftMetadata;
}

export interface OutcomeDraft {
  id: string;
  slug: string;
  name: string;
  /** The label this draft publishes as. */
  version: string;
  status: 'draft';
  /** Send it back as `expectedRevision` to change or publish the draft. */
  revision: number;
  tagline: string | null;
  description: string | null;
  longDescription: string | null;
  category: string | null;
  tags: string[];
  visibility: OutcomeVisibility;
  /**
   * The authored form. A draft the dashboard builder last wrote is read back
   * from what it compiled to. Null when that draft holds something a composition
   * cannot carry; sending a composition replaces what it does.
   */
  composition: OutcomeComposition | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutcomeDraftResponse {
  draft: OutcomeDraft;
}

/** Query of `GET /v1/outcome-drafts`. */
export interface ListOutcomeDraftsQuery {
  /** 1–100, default 20. */
  limit?: number;
  cursor?: string;
}

export interface ListOutcomeDraftsResponse {
  drafts: OutcomeDraft[];
  nextCursor: string | null;
}

/** One reason a draft cannot be published. */
export interface OutcomeDraftIssue {
  /**
   * `missing_source`, `unknown_step`, `forward_reference`, `unknown_field`, `unknown_output`,
   * `incompatible_type`, `result_unresolved`, `no_results`, `capability_unresolved`, `contract`,
   * `no_name` or `no_steps`.
   */
  code: string;
  message: string;
  stepId?: string;
  inputKey?: string;
  resultKey?: string;
}

/** Answer of `POST /v1/outcome-drafts/{id}/validate`. Nothing is written. */
export interface OutcomeDraftValidation {
  /** The revision that was checked. */
  revision: number;
  publishable: boolean;
  issues: OutcomeDraftIssue[];
}

/** `published` of `POST /v1/outcome-drafts/{id}/publish`. */
export interface PublishedOutcomeVersion {
  slug: string;
  /** Pass it as `outcomeVersion` to run or quote exactly this version. */
  version: string;
  publishedAt: string;
  /** The outcome runs attach to. For a next-version draft it is the published outcome, and the draft id stops existing. */
  outcomeId: string;
  /** The draft revision that was published. */
  revision: number;
}

export interface PublishOutcomeDraftResponse {
  published: PublishedOutcomeVersion;
}

/** Error codes of the draft routes, with their HTTP status. */
export type OutcomeDraftErrorCode =
  | 'INVALID_INPUT' // 400
  | 'INVALID_COMPOSITION' // 400
  | 'DRAFT_NOT_FOUND' // 404
  | 'OUTCOME_NOT_FOUND' // 404
  | 'SLUG_TAKEN' // 409
  | 'REVISION_CONFLICT' // 409, details.currentRevision
  | 'MANAGED_OUTCOME' // 409
  | 'VALIDATION_FAILED'; // 422, details.issues

/** A revision started from a finished run (`OutcomeRun.revisions`). */
export interface OutcomeRunRevisionRef {
  runId: string;
  status: OutcomeRunStatus;
  createdAt: string;
}

/**
 * Which declared results a finished run delivered (whizai-platform
 * docs/outcome-output-contract.md). An empty list or string is a value; null and an absent key
 * are not.
 */
export interface OutcomeOutputContract {
  /**
   * `satisfied`: every declared result has a value. `partial`: some do not, and the run still
   * succeeded. `unsatisfied`: none does, and the run is `FAILED` with `errorCode`
   * `OUTPUT_CONTRACT_UNSATISFIED`. `undeclared`: the version declares no results.
   */
  status: 'satisfied' | 'partial' | 'unsatisfied' | 'undeclared';
  /** Result keys the version declares. */
  declared: string[];
  /** Declared keys the run has a value for. */
  produced: string[];
  /** Declared keys the run has no value for. */
  missing: string[];
}

/** `outcomeRun` of `GET /v1/outcomes/runs/{id}`. */
export interface OutcomeRun {
  id: string;
  /** The app the run belongs to; null when it was started with none. */
  appId?: string | null;
  /** True for an interactive item run; read `GET /v1/outcomes/runs/{id}/workspace` for its state. */
  interactive?: boolean;
  /** Set on a revision of a finished run: the run it started from. */
  revisionOfRunId?: string | null;
  /** Revisions started from this run, newest first (at most 20). Empty for a run that is not interactive. */
  revisions?: OutcomeRunRevisionRef[];
  /** True when this is a finished interactive run and the deployment enables revisions. */
  revisable?: boolean;
  status: OutcomeRunStatus;
  outcomeSlug: string;
  outcomeVersion: string;
  variantSlug: string | null;
  /** Variant-merged inputs the run executed with. */
  inputs: Record<string, unknown>;
  /** Assembled by the worker on completion; null until then. */
  result: Record<string, unknown> | null;
  /**
   * Null while there is nothing to report: the run has not finished, it failed before its results
   * were assembled, or it is interactive. Absent from a gateway older than this field.
   */
  outputContract?: OutcomeOutputContract | null;
  errorMessage: string | null;
  errorCode: string | null;
  estimatedACU: number | null;
  /** Populated on completion. */
  acuConsumed: number | null;
  /** ISO-8601. */
  startedAt: string;
  /** ISO-8601; null until terminal. */
  completedAt: string | null;
  /** What started this run, when an automation did. */
  automation?: {
    executionId: string;
    automationId: string | null;
    automationName: string | null;
    source: { kind: string | null; id: string | null } | null;
    depth: number;
    rootRunId: string | null;
  } | null;
}

export interface GetOutcomeRunResponse {
  outcomeRun: OutcomeRun;
}

/** One delivered asset (an ACTIVE artifact linked to the run), oldest first. */
export interface OutcomeRunAsset {
  id: string;
  /** Artifact contract type, e.g. `image.generated`. */
  type: string;
  storageRef: string;
  metadata: Record<string, unknown> | null;
  tags: string[];
  /** ISO-8601. */
  createdAt: string;
}

export interface OutcomeRunAssetsResponse {
  assets: OutcomeRunAsset[];
}

/** One result of a successful run (`GET /v1/outcomes/runs/{id}/results`). */
export interface OutcomeRunResult {
  key: string;
  label: string;
  kind: 'text' | 'json' | 'image' | 'video' | 'audio' | 'file';
  value: unknown;
  /** The author saves this output to Assets on every run. */
  autoSave: boolean;
  /** The asset this result already is, or null. */
  artifactId: string | null;
}

/** Answer of `POST /v1/outcomes/runs/{id}/results/{key}/save`; repeats return the same `artifactId`. */
export interface SavedOutcomeResult {
  artifactId: string;
  appId: string;
  created: boolean;
}

/** One row of `GET /v1/outcomes/{slug}/runs` (newest first). */
export interface OutcomeRunSummary {
  id: string;
  status: OutcomeRunStatus;
  outcomeSlug: string;
  outcomeVersion: string;
  variantSlug: string | null;
  errorMessage: string | null;
  errorCode: string | null;
  estimatedACU: number | null;
  acuConsumed: number | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
  /** First image asset, for thumbnails. */
  previewArtifact: { id: string; type: string; storageRef: string } | null;
}

/** Query of `GET /v1/outcomes/{slug}/runs`. */
export interface ListOutcomeRunsQuery {
  /** 1–100, default 20. */
  limit?: number;
  /** `nextCursor` of the previous page. */
  cursor?: string;
}

export interface ListOutcomeRunsResponse {
  runs: OutcomeRunSummary[];
  nextCursor: string | null;
}

/** Error codes the create route returns, with their HTTP status. */
export type RunOutcomeErrorCode =
  | 'INVALID_INPUT' // 400
  | 'INVALID_VARIANT' // 400
  | 'UNAUTHENTICATED' // 401
  | 'INSUFFICIENT_BALANCE' // 402, details.purchase
  | 'APP_MISMATCH' // 403, an app-bound API key named a different appId
  | 'OUTCOME_NOT_FOUND' // 404
  | 'APP_NOT_FOUND' // 404, appId unknown or not the caller's
  | 'BILLING_NOT_PROVISIONED' // 409
  | 'IDEMPOTENCY_CONFLICT' // 409
  | 'INTERNAL_ERROR'; // 500

/** Error body of every outcome route. */
export interface OutcomeErrorResponse {
  /** A `RunOutcomeErrorCode`, `OUTCOME_RUN_NOT_FOUND` on the read routes, or another code. */
  error: string;
  message: string;
  details?: Record<string, unknown> & {
    /** INSUFFICIENT_BALANCE only: where to add ACU. */
    purchase?: { url: string; canSelfServe: boolean };
  };
}

// ---------------------------------------------------------------------------
// Interactive item runs
//
// Mirrors whizai-platform packages/capabilities/src/interactive/commands.ts
// (`InteractiveCommand`, `CommandResult`), interactive/workspace.ts
// (`describeWorkspace`, the single source of the workspace shape) and the
// interactive routes in apps/api-gateway/src/routes/v1/outcomes.ts.
// ---------------------------------------------------------------------------

/** A new revision of a description (`slot: 'description'`) or a run input (`itemId: ''`, `slot: 'input:<fieldKey>'`). */
export interface ApplyEditCommand {
  action: 'apply_edit';
  /** Item id, or `''` for a run input. */
  itemId: string;
  /** `description`, or `input:<fieldKey>` for a run input. */
  slot: string;
  /** The slot's current chosen revision. */
  expectedRevisionId: string;
  fields: Record<string, string>;
  /** Return the affected scope (`result.preview.affected`) without applying. */
  preview?: boolean;
}

/** Choose (or keep) a revision. Choosing a revision that is itself out of date is refused. */
export interface ChooseVersionCommand {
  action: 'choose_version';
  itemId: string;
  slot: string;
  revisionId: string;
  /** The slot's current choice, or null when nothing is chosen. */
  expectedRevisionId: string | null;
  preview?: boolean;
}

export interface GenerateTarget {
  itemId: string;
  /** The exact revision the stage must consume. */
  sourceRevisionId?: string;
}

/** Authorize exactly the listed targets for one stage, or `assemble`. */
export interface GenerateCommand {
  action: 'generate';
  /** A stage key (e.g. `image`, `clip`) or `assemble`. */
  operation: string;
  targets: GenerateTarget[];
  /** Choose `sourceRevisionId` first ("Use this image and generate video"). */
  chooseSource?: boolean;
  /** A new candidate; the current choice is kept. */
  tryAnother?: boolean;
  /** For `assemble`, the exact ordered clips. */
  expectedSourceRevisionIds?: string[];
}

/** One-shot repair of one item's description; returns a candidate. */
export interface RegenerateItemCommand {
  action: 'regenerate_item';
  itemId: string;
  expectedRevisionId: string;
  /** At most 1000 chars. */
  instructions?: string;
}

/** A full alternative plan, as a candidate. */
export interface RegeneratePlanCommand {
  action: 'regenerate_plan';
}

/** Replace the plan with a candidate; starts a new manifest and reuses no media. */
export interface ReplacePlanCommand {
  action: 'replace_plan';
  planRevisionId: string;
  expectedControlRevision: number;
}

/** A bounded grant over the current items: reuse current choices, generate the rest, assemble. */
export interface FinishRemainingCommand {
  action: 'finish_remaining';
  expectedControlRevision: number;
  /** Cap for this authorization; must cover the estimate (else 400 BUDGET_BELOW_ESTIMATE). */
  budgetAcu?: number;
  /** Return the scope and estimate (`result.preview`, an `InteractiveRemainingWork`) without authorizing. */
  preview?: boolean;
}

/** One edit inside a `revise` command: the same target and fields as `apply_edit`. */
export interface RevisionEdit {
  /** Item id, or `''` for a run input. */
  itemId: string;
  /** `description`, or `input:<fieldKey>` for a run input. */
  slot: string;
  /** The chosen revision this edit replaces. */
  expectedRevisionId: string;
  /** `{ value }` for a run input; item fields for a description. */
  fields: Record<string, string>;
}

/**
 * Several edits, their effect and their authorization as one step. With `preview: true`
 * nothing is written: `result.preview` is the `RevisionPlan` for the state after the edits and
 * `result.controlRevision` is the state it was computed from. Without it the edits are applied
 * only if `expectedControlRevision` still matches (409 STATE_CHANGED otherwise) and exactly the
 * plan's `work` is authorized, capped at `budgetAcu` (400 BUDGET_BELOW_ESTIMATE below the
 * estimate, and nothing is written). 404 `not_available` where revisions are not enabled.
 */
export interface ReviseCommand {
  action: 'revise';
  /** 1 to 50 edits, at most one per slot. */
  edits: RevisionEdit[];
  expectedControlRevision: number;
  /** Cap for the work this revision starts; defaults to the estimate. */
  budgetAcu?: number;
  preview?: boolean;
}

/** What a `revise` command would do (or did): `result.preview` of `revise`. */
export interface RevisionPlan {
  /** Chosen results that go out of date, each with the change that caused it. */
  affected: Array<InteractiveStaleSlot & { label: string }>;
  /** Chosen results that stay current and are reused as they are. */
  retained: Array<{ itemId: string; slot: string; label: string; revisionId: string; number: number; sha256: string | null }>;
  /** Every unit of work that would run, and nothing else. */
  work: Array<{ itemId: string; operation: string; label: string; kind: InteractiveStageKind; estimateAcu: number }>;
  generate: Record<string, number>;
  inProgress: InteractiveRemainingWork['inProgress'];
  /** Not empty means the revision is refused (409 PREREQUISITE_MISSING). */
  blocked: InteractiveRemainingWork['blocked'];
  estimateAcu: number;
}

/** What a stage produces: a file (`image`, `video`, `file`) or a written value (`json`). */
export type InteractiveStageKind = 'image' | 'video' | 'json' | 'file';

/** `POST /v1/outcomes/runs/{id}/revisions`: the revision run of a finished interactive run. */
export interface OutcomeRunRevisionResponse {
  outcomeRun: {
    id: string;
    status: OutcomeRunStatus;
    outcomeSlug: string;
    outcomeVersion: string;
    interactive: true;
    revisionOfRunId: string;
    startedAt: string;
  };
  statusUrl: string;
  workspace: InteractiveWorkspace;
}

/** Revoke automatic grants (`pause`) or everything (`cancel`). Submitted work still settles. */
export interface PauseOrCancelCommand {
  action: 'pause' | 'cancel';
  expectedControlRevision?: number;
}

/** A new attempt for a failed invocation with unchanged inputs. */
export interface RetryCommand {
  action: 'retry';
  invocationId: string;
  /** Required when the failed attempt's acceptance is unknown (409 ACKNOWLEDGE_UNCERTAIN otherwise). */
  acknowledgeUncertain?: boolean;
}

/** One interactive command; `action` selects the shape. */
export type InteractiveCommand =
  | ApplyEditCommand
  | ChooseVersionCommand
  | GenerateCommand
  | RegenerateItemCommand
  | RegeneratePlanCommand
  | ReplacePlanCommand
  | FinishRemainingCommand
  | ReviseCommand
  | PauseOrCancelCommand
  | RetryCommand;

export type InteractiveCommandAction = InteractiveCommand['action'];

/** Body of `POST /v1/outcomes/runs/{id}/commands`. */
export interface InteractiveCommandRequest {
  /**
   * Idempotency key, 8–200 chars. Required unless `command.preview` is true. Replaying it
   * returns the original result (200); reusing it with a different command is 409
   * ACTION_KEY_REUSED.
   */
  clientActionId?: string;
  command: InteractiveCommand;
}

/** A chosen revision that a command made out of date. */
export interface InteractiveStaleSlot {
  itemId: string;
  slot: string;
  revisionId: string;
  reason: string;
}

/** `result` of a command response. */
export interface InteractiveCommandResult {
  controlRevision: number;
  invocationIds: string[];
  /** Invocations an identical earlier authorization already created. */
  reusedInvocationIds: string[];
  newlyOutOfDate: InteractiveStaleSlot[];
  cancelledInvocationIds: string[];
  /** Submitted work whose inputs changed; it may still finish and be charged. */
  inFlightAffected: string[];
  grantId?: string;
  revisionId?: string;
  /**
   * Only for `preview: true`: `{ affected: InteractiveStaleSlot[] }` for `apply_edit` /
   * `choose_version`, an `InteractiveRemainingWork` for `finish_remaining`. `revise` returns
   * its `RevisionPlan` here with and without `preview`.
   */
  preview?: { affected: InteractiveStaleSlot[] } | InteractiveRemainingWork | RevisionPlan | Record<string, unknown>;
  /** True when this is the stored result of an earlier command with the same `clientActionId`. */
  replayed?: boolean;
  /** True when the command queued work. */
  dispatch: boolean;
}

/** Response of `POST /v1/outcomes/runs/{id}/commands` (202 applied, 200 replay). */
export interface InteractiveCommandResponse {
  result: InteractiveCommandResult;
  workspace: InteractiveWorkspace;
}

/** Error codes the command route returns, with their HTTP status. */
export type InteractiveCommandErrorCode =
  | 'INVALID_INPUT' // 400
  | 'INVALID_OPERATION' // 400
  | 'NO_CHANGE' // 400
  | 'BUDGET_BELOW_ESTIMATE' // 400
  | 'UNAUTHENTICATED' // 401
  | 'INSUFFICIENT_BALANCE' // 402
  | 'BUDGET_EXHAUSTED' // 402
  | 'OUTCOME_RUN_NOT_FOUND' // 404, also another caller's run
  | 'NOT_FOUND' // 404, a revision outside this run
  | 'STATE_CHANGED' // 409
  | 'REVISION_OUT_OF_DATE' // 409
  | 'PREREQUISITE_MISSING' // 409
  | 'RETRY_REQUIRED' // 409
  | 'ACKNOWLEDGE_UNCERTAIN' // 409
  | 'ACTION_KEY_REUSED' // 409
  | 'GRANT_INACTIVE' // 409
  | 'RUN_TERMINAL' // 409
  | 'NOT_REVISABLE' // 409, a revision of a run that has not succeeded
  | 'OUTCOME_RESERVATION_UNAVAILABLE' // 409
  | 'NOT_INTERACTIVE'; // 409, a graph-walk run

/** Error body of the command route: the current workspace rides along when the run could be read. */
export interface InteractiveCommandErrorResponse {
  error: string;
  message?: string;
  details?: Record<string, unknown>;
  workspace?: InteractiveWorkspace;
}

/** One immutable revision of a slot. */
export interface InteractiveRevisionView {
  id: string;
  number: number;
  kind: string;
  content: unknown;
  asset: { url: string; sha256: string | null; bytes: number | null; mimeType: string | null } | null;
  provenance: string;
  producedByInvocationId: string | null;
  /** Derivation history only (what a repair started from). */
  baseRevisionId: string | null;
  /** Live dependencies that decide freshness. */
  inputRevisionIds: string[];
  /** ISO-8601. */
  createdAt: string;
  /** False when a live dependency is no longer chosen or current. */
  current: boolean;
  staleReason: string | null;
  chosen: boolean;
}

/** Invocation lifecycle state. */
export type InteractiveInvocationState =
  | 'queued'
  | 'submitting'
  | 'running'
  | 'reconciling'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

/** One logical unit of work (one attempt). */
export interface InteractiveInvocationView {
  id: string;
  operation: string;
  /** `''` for run-level work (plan, assembly). */
  itemId: string;
  generation: number;
  attempt: number;
  state: InteractiveInvocationState;
  stateLabel: string;
  inputRevisionIds: string[];
  baseRevisionId: string | null;
  outputRevisionIds: string[];
  estimateAcu: number | null;
  actualAcu: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  actor: { type: string | null; id: string | null };
  grantId: string | null;
  retryOfId: string | null;
  createdAt: string;
  submittedAt: string | null;
  completedAt: string | null;
}

/** The next action on a slot, with its estimate or the reason it is unavailable. */
export interface InteractiveActionView {
  operation: string;
  label: string;
  enabled: boolean;
  reason: string | null;
  estimateAcu: number;
  sourceRevisionId: string | null;
}

/** Selection decision for a slot. `default_first` is a highlighted first result, never human approval. */
export type InteractiveSelectionDecision = 'kept' | 'selected' | 'default_first' | 'accepted_by_policy';

/** One slot (a run input, an item description, an item stage, or the assembly). */
export interface InteractiveSlotView {
  slot: string;
  label: string;
  /** Human status, e.g. `Not generated`, `Running`, `Out of date`, `Ready to review · new candidate`. */
  status: string;
  chosen: InteractiveRevisionView | null;
  decision: InteractiveSelectionDecision | null;
  /** `<actorType>` or `<actorType>:<actorId>`. */
  decisionActor: string | null;
  selectionRevisionId: string | null;
  /** Newest first. */
  versions: InteractiveRevisionView[];
  active: InteractiveInvocationView | null;
  lastFailure: InteractiveInvocationView | null;
  next: InteractiveActionView | null;
  tryAnother: InteractiveActionView | null;
}

export interface InteractiveItemView {
  id: string;
  position: number;
  /** 1-based story order. */
  number: number;
  label: string;
  description: InteractiveSlotView;
  /** One per declared stage, in stage order. */
  stages: InteractiveSlotView[];
}

/** What `finish_remaining` would do over the current items. */
export interface InteractiveRemainingWork {
  reuse: Array<{ itemId: string; slot: string; revisionId: string; number: number }>;
  /** Units to generate, per operation. */
  generate: Record<string, number>;
  inProgress: Array<{ itemId: string; operation: string; invocationId: string }>;
  blocked: Array<{ itemId: string; operation: string; reason: string }>;
  estimateAcu: number;
  /** Units of work still to finish inside the scope (new + in progress). */
  pending: number;
}

/** One named result of a run without an assembly. */
export interface InteractiveResultView {
  key: string;
  label: string;
  stage: string;
  kind: InteractiveStageKind | string;
  /** True when the stage's chosen revision matches the current inputs. */
  current: boolean;
  revisionId: string | null;
  asset: { url: string; sha256: string | null; bytes: number | null; mimeType: string | null } | null;
  /** The written value of a `json` stage (or the part of it the result names); null otherwise. */
  value: unknown;
}

/** `GET /v1/outcomes/runs/{id}/workspace` — server-derived state of an interactive run. */
export interface InteractiveWorkspace {
  runId: string;
  status: OutcomeRunStatus;
  mode: OutcomeExecutionPolicy;
  /** Send as `expectedControlRevision` on run-level commands. */
  controlRevision: number;
  manifestRevision: number;
  paused: boolean;
  definition: { slug: string; version: string };
  collection: { itemLabel: string; size: number; fields: unknown };
  stages: Array<{ key: string; label: string; kind: InteractiveStageKind | string; estimateAcu: number }>;
  /** Set on a revision of a finished run: the run it started from. */
  revisionOfRunId?: string | null;
  /** Whether `revise` and `POST /v1/outcomes/runs/{id}/revisions` are available in this deployment. */
  features?: { revisions: boolean };
  /** Mixed-state summary, e.g. `2 clips running · 3 clips ready · 1 shot awaiting review`. */
  summary: string;
  spend: {
    incurredAcu: number;
    outstandingAcu: number;
    committedAcu: number;
    reservedAcu: number | null;
    reservationStatus: string | null;
    automaticCapAcu: number | null;
  };
  /** The idea and shared inputs, as slots `input:<fieldKey>` with `itemId: ''`. */
  inputs: InteractiveSlotView[];
  /** Null when the definition declares its items instead of planning them. */
  plan: {
    chosen: InteractiveRevisionView | null;
    candidates: InteractiveRevisionView[];
    active: InteractiveInvocationView | null;
    lastFailure: InteractiveInvocationView | null;
    estimateAcu: number;
  } | null;
  /** In story order. */
  items: InteractiveItemView[];
  /** Named results of a run that returns a set of files and values instead of one assembled video. */
  results?: InteractiveResultView[];
  /** Null when the run's result is its named results. */
  assembly: (InteractiveSlotView & {
    readyCount: number;
    requiredCount: number;
    blocker: string | null;
    /** Send as `expectedSourceRevisionIds` with `generate` `assemble`. */
    expectedSourceRevisionIds: string[] | null;
    next: InteractiveActionView;
  }) | null;
  /** Null until the plan has produced items. */
  finishRemaining: (InteractiveRemainingWork & { enabled: boolean; reason: string | null }) | null;
  automatic: { grantId: string; kind: string; budgetAcu: number | null; scope: unknown } | null;
  invocations: InteractiveInvocationView[];
  /** The run's result once SUCCEEDED; null otherwise. */
  result: unknown;
}

/** A revision as the invocation inspector describes it. */
export interface InteractiveInvocationRevisionRef {
  id: string;
  /** Present (true) only when the revision could not be read. */
  unavailable?: true;
  itemId?: string;
  slot?: string;
  number?: number;
  sha256?: string | null;
  /** Signed parameters replaced with `[redacted]`. */
  url?: string | null;
  /** Text and JSON revisions only. */
  content?: unknown;
}

/** Whether the provider accepted the attempt. */
export type InteractiveInvocationAcceptance =
  | 'not_submitted'
  | 'submitted'
  | 'provider_accepted_or_running'
  | 'acceptance_unknown';

/** One workflow step of an invocation, as submitted. */
export interface InteractiveInvocationStep {
  stepId: string;
  stepType: string;
  status: string;
  attempt: number;
  startedAt: string | null;
  finishedAt: string | null;
  errorMessage: string | null;
  /** What the workflow handed the step after its input mapping. */
  stepInput: unknown;
  /** What the step reports it sent to its provider or tool, when it records it. */
  submittedRequest: unknown;
  /** The served model, when the step reports it. */
  resolvedModel: string | null;
  output: unknown;
}

/** `GET /v1/outcomes/runs/{id}/invocations/{invocationId}`. Credentials and signed URL parameters are `[redacted]`. */
export interface InteractiveInvocationDetail {
  invocation: InteractiveInvocationView;
  /** The exact source revisions, with content hashes. */
  sources: InteractiveInvocationRevisionRef[];
  /** The derivation base, for a repair. */
  base: InteractiveInvocationRevisionRef | null;
  outputs: InteractiveInvocationRevisionRef[];
  /** The capability input Whiz resolved from the chosen revisions. */
  resolvedByWhiz: unknown;
  capabilityRun: {
    id: string;
    status: string;
    workflowRunId: string | null;
    capabilityVersionId: string | null;
    durationMs: number | null;
    errorMessage: string | null;
  } | null;
  acceptance: InteractiveInvocationAcceptance;
  steps: InteractiveInvocationStep[];
  cost: { estimatedAcu: number | null; actualAcu: number | null; actualCostCents: number | null } | null;
  fingerprint: string;
}

/** One entry of the durable trail (edits, choices, grants, dispatch, late completions, pause, cancel). */
export interface OutcomeRunEvent {
  id: string;
  outcomeRunId: string;
  type: string;
  actorType: string;
  actorId: string | null;
  itemId: string | null;
  data: Record<string, unknown> | null;
  /** ISO-8601. */
  createdAt: string;
}

/** `GET /v1/outcomes/runs/{id}/events`, oldest first, at most 1000. */
export interface OutcomeRunEventsResponse {
  events: OutcomeRunEvent[];
}

/** Body of `POST /v1/outcome-drafts/generate`. */
export interface GenerateOutcomeDraftRequest {
  /** What the outcome should do, in plain language. 10–2000 characters. */
  description: string;
  /**
   * Makes a retry return the operation the first call started. The same key with a different
   * description is refused with 409 `IDEMPOTENCY_KEY_REUSED`.
   */
  idempotencyKey?: string;
}

export type OutcomeOperationStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';

/** Statuses at which an operation is finished and will not change further. */
export const TERMINAL_OUTCOME_OPERATION_STATUSES: readonly OutcomeOperationStatus[] = [
  'succeeded',
  'failed',
  'cancelled',
];

/** The draft a generation operation made. Read it whole with `GET /v1/outcome-drafts/{id}`. */
export interface GeneratedOutcomeDraft {
  id: string;
  slug: string;
  revision: number;
  /** Whether the draft passes the publish check as it stands. */
  publishable: boolean;
}

/**
 * A long-running operation (`GET /v1/operations/{id}`). The only kind today is
 * `outcome_draft_generation`. It never publishes and never runs anything.
 */
export interface OutcomeOperation {
  id: string;
  kind: 'outcome_draft_generation';
  status: OutcomeOperationStatus;
  createdAt: string;
  /** When the operation reached `succeeded`, `failed` or `cancelled`. */
  completedAt?: string;
  /** Present when `succeeded`. */
  result?: {
    draft: GeneratedOutcomeDraft;
    /** What stops the draft from being published, in sentences. Empty when it is publishable. */
    problems: string[];
    /** What the description asked for that no available capability does. Empty when nothing. */
    missing: string;
  };
  /** Present when `failed` or `cancelled`. */
  error?: { code: 'PLANNING_FAILED' | 'CANCELLED'; message: string };
}

/** Answer of `POST /v1/outcome-drafts/generate`: 202 when started, 200 when the key replayed one. */
export interface GenerateOutcomeDraftResponse {
  operationId: string;
  /** Path to poll, `/v1/operations/{operationId}`. */
  statusUrl: string;
  operation: OutcomeOperation;
}

export interface GetOutcomeOperationResponse {
  operation: OutcomeOperation;
}
