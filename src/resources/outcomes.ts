/**
 * Outcomes resource — run a published outcome by slug, poll it to a terminal
 * status, and read the assets it delivered. Interactive item runs are driven
 * with `workspace()`, `command()`, `invocation()` and `events()`; a finished one
 * is revised in a revision run opened with `createRevision()`.
 */

import { AxiosInstance } from 'axios';
import { v4 as uuidv4 } from 'uuid';
import {
  CreateOutcomeDraftRequest,
  GenerateOutcomeDraftRequest,
  GenerateOutcomeDraftResponse,
  OutcomeOperation,
  TERMINAL_OUTCOME_OPERATION_STATUSES,
  ListOutcomeDraftsQuery,
  ListOutcomeDraftsResponse,
  OutcomeDraft,
  OutcomeDraftValidation,
  PublishedOutcomeVersion,
  UpdateOutcomeDraftRequest,
  InteractiveCommand,
  InteractiveCommandRequest,
  InteractiveCommandResponse,
  InteractiveInvocationDetail,
  InteractiveWorkspace,
  ListOutcomesQuery,
  ListOutcomesResponse,
  OutcomeDetail,
  OutcomeVersionSummary,
  ListOutcomeRunsQuery,
  ListOutcomeRunsResponse,
  OutcomeRun,
  OutcomeRunAsset,
  OutcomeRunEvent,
  OutcomeRunHandle,
  OutcomeRunRevisionResponse,
  OutcomeRunQuote,
  OutcomeRunResult,
  SavedOutcomeResult,
  QuoteOutcomeRequest,
  RunOutcomeRequest,
  TERMINAL_OUTCOME_RUN_STATUSES,
} from '../types';
import { TimeoutError } from '../errors';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Everything in the create body except `inputs`. */
export type RunOutcomeOptions = Omit<RunOutcomeRequest, 'inputs'>;

export interface PollOutcomeRunOptions {
  /** Polling interval in ms. Default: 2000 */
  interval?: number;
  /** Overall timeout in ms. Default: 600_000 (10 min) */
  timeout?: number;
  onUpdate?: (run: OutcomeRun) => void;
}

export interface PollOutcomeOperationOptions {
  /** Polling interval in ms. Default: 3000 */
  interval?: number;
  /** Overall timeout in ms. Default: 300_000 (5 min) */
  timeout?: number;
  onUpdate?: (operation: OutcomeOperation) => void;
}

export interface OutcomeCommandOptions {
  /**
   * Idempotency key (8–200 chars). Generated (UUID v4) when omitted, except for
   * a preview command (`command.preview === true`), which takes none. Pass your
   * own to make a retry of the same user action replay instead of acting twice.
   */
  clientActionId?: string;
}

export class OutcomesResource {
  constructor(private readonly http: AxiosInstance) {}

  /**
   * Published outcomes the key can run, cursor-paginated (`GET /v1/outcomes`): the
   * organization's own, or the marketplace's with `scope: 'marketplace'`.
   */
  async list(query: ListOutcomesQuery = {}): Promise<ListOutcomesResponse> {
    const res = await this.http.get('/v1/outcomes', { params: query });
    const data = res.data ?? {};
    return { outcomes: data.outcomes ?? [], nextCursor: data.nextCursor ?? null };
  }

  /**
   * One outcome: the inputs a run takes (`inputs.fields`) and the results it returns
   * (`GET /v1/outcomes/{slug}`). With `version`, the outcome as that version published it
   * (`GET /v1/outcomes/{slug}/versions/{version}`); without, the latest.
   */
  async get(slug: string, version?: string): Promise<OutcomeDetail> {
    const base = `/v1/outcomes/${encodeURIComponent(slug)}`;
    const res = await this.http.get(version ? `${base}/versions/${encodeURIComponent(version)}` : base);
    return res.data.outcome as OutcomeDetail;
  }

  /** Every published version of an outcome, newest first (`GET /v1/outcomes/{slug}/versions`). */
  async versions(slug: string): Promise<OutcomeVersionSummary[]> {
    const res = await this.http.get(`/v1/outcomes/${encodeURIComponent(slug)}/versions`);
    return (res.data?.versions ?? []) as OutcomeVersionSummary[];
  }

  /**
   * Start a run of the published outcome `slug` (`POST /v1/outcomes/{slug}/runs`).
   * `inputs` are keyed by the outcome's unlocked `fieldKey`s. Resolves with the
   * run handle for both a new run (202) and an idempotent replay (200).
   */
  async run(
    slug: string,
    inputs: Record<string, unknown>,
    options: RunOutcomeOptions = {}
  ): Promise<OutcomeRunHandle> {
    const body: RunOutcomeRequest = { ...options, inputs };
    const res = await this.http.post(`/v1/outcomes/${encodeURIComponent(slug)}/runs`, body);
    return res.data.outcomeRun as OutcomeRunHandle;
  }

  /**
   * Create a draft from an authored composition (`POST /v1/outcome-drafts`). The platform compiles
   * it. A draft is saved even when it could not be published yet: ask `validateDraft`.
   * Needs the `outcomes.write` scope by name. 409 `SLUG_TAKEN` when the slug is in use.
   */
  async createDraft(request: CreateOutcomeDraftRequest): Promise<OutcomeDraft> {
    const res = await this.http.post('/v1/outcome-drafts', request);
    return res.data.draft as OutcomeDraft;
  }

  /**
   * Start planning a draft from a description (`POST /v1/outcome-drafts/generate`). Resolves at
   * once with the operation; the draft exists only when the operation has `succeeded`. Nothing is
   * published or run. Needs `outcomes.write`. An organization may have only a few unfinished at
   * once (429 `PLANNING_LIMIT`). `idempotencyKey` makes a retry return the first operation.
   */
  async generateDraft(request: GenerateOutcomeDraftRequest): Promise<GenerateOutcomeDraftResponse> {
    const res = await this.http.post('/v1/outcome-drafts/generate', request);
    return res.data as GenerateOutcomeDraftResponse;
  }

  /** One operation (`GET /v1/operations/{id}`). `result.draft` is set once it `succeeded`. */
  async getOperation(operationId: string): Promise<OutcomeOperation> {
    const res = await this.http.get(`/v1/operations/${encodeURIComponent(operationId)}`);
    return res.data.operation as OutcomeOperation;
  }

  /**
   * Poll an operation until it is `succeeded`, `failed` or `cancelled`, or the timeout elapses
   * (throws {@link TimeoutError}; the operation keeps going on the platform). A `failed`
   * operation resolves; check `status` and `error`.
   */
  async waitForOperation(
    operationId: string,
    options: PollOutcomeOperationOptions = {}
  ): Promise<OutcomeOperation> {
    const interval = options.interval ?? 3000;
    const timeout = options.timeout ?? 300_000;
    const start = Date.now();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const operation = await this.getOperation(operationId);
      options.onUpdate?.(operation);
      if (TERMINAL_OUTCOME_OPERATION_STATUSES.includes(operation.status)) return operation;
      if (Date.now() - start >= timeout) {
        throw new TimeoutError(`Operation ${operationId} did not finish within ${timeout}ms`);
      }
      await sleep(interval);
    }
  }

  /** The organization's drafts, most recently changed first (`GET /v1/outcome-drafts`). */
  async listDrafts(query: ListOutcomeDraftsQuery = {}): Promise<ListOutcomeDraftsResponse> {
    const res = await this.http.get('/v1/outcome-drafts', { params: query });
    const data = res.data ?? {};
    return { drafts: data.drafts ?? [], nextCursor: data.nextCursor ?? null };
  }

  /** One draft, with the `revision` to send back when changing or publishing it. */
  async getDraft(draftId: string): Promise<OutcomeDraft> {
    const res = await this.http.get(`/v1/outcome-drafts/${encodeURIComponent(draftId)}`);
    return res.data.draft as OutcomeDraft;
  }

  /**
   * Change a draft (`PATCH /v1/outcome-drafts/{id}`). `expectedRevision` is the revision last
   * read; if the draft has changed since, nothing is written and the call fails with 409
   * `REVISION_CONFLICT` (`details.currentRevision`). Returns the draft at its new revision.
   */
  async updateDraft(draftId: string, request: UpdateOutcomeDraftRequest): Promise<OutcomeDraft> {
    const res = await this.http.patch(`/v1/outcome-drafts/${encodeURIComponent(draftId)}`, request);
    return res.data.draft as OutcomeDraft;
  }

  /** Delete a draft. A published outcome is not deleted here. */
  async deleteDraft(draftId: string): Promise<void> {
    await this.http.delete(`/v1/outcome-drafts/${encodeURIComponent(draftId)}`);
  }

  /** Whether the draft can be published, and what stops it. Writes nothing. */
  async validateDraft(draftId: string): Promise<OutcomeDraftValidation> {
    const res = await this.http.post(`/v1/outcome-drafts/${encodeURIComponent(draftId)}/validate`, {});
    return res.data as OutcomeDraftValidation;
  }

  /**
   * Publish exactly the revision named (`POST /v1/outcome-drafts/{id}/publish`). Runs nothing.
   * Needs the `outcomes.publish` scope by name. 409 `REVISION_CONFLICT` when the draft has moved
   * on; 422 `VALIDATION_FAILED` with `details.issues` when it does not pass the publish check.
   */
  async publishDraft(draftId: string, expectedRevision: number): Promise<PublishedOutcomeVersion> {
    const res = await this.http.post(`/v1/outcome-drafts/${encodeURIComponent(draftId)}/publish`, {
      expectedRevision,
    });
    return res.data.published as PublishedOutcomeVersion;
  }

  /**
   * A draft of the next version of an outcome the organization published
   * (`POST /v1/outcomes/{slug}/drafts`). Returns the draft already open if there is one.
   */
  async draftNextVersion(slug: string): Promise<OutcomeDraft> {
    const res = await this.http.post(`/v1/outcomes/${encodeURIComponent(slug)}/drafts`, {});
    return res.data.draft as OutcomeDraft;
  }

  /**
   * What a run of `slug` with these inputs would hold from the balance, and whether it would
   * start now (`POST /v1/outcomes/{slug}/quote`). Nothing is started. Inputs may be incomplete:
   * an unset input is priced at its default. `canStart: false` still resolves; `refusal` says why.
   * One credit is one ACU.
   */
  async quote(slug: string, request: QuoteOutcomeRequest = {}): Promise<OutcomeRunQuote> {
    const res = await this.http.post(`/v1/outcomes/${encodeURIComponent(slug)}/quote`, request);
    return res.data.quote as OutcomeRunQuote;
  }

  /** One run's status and, once finished, its `result` (`GET /v1/outcomes/runs/{id}`). */
  async getRun(runId: string): Promise<OutcomeRun> {
    const res = await this.http.get(`/v1/outcomes/runs/${encodeURIComponent(runId)}`);
    return res.data.outcomeRun as OutcomeRun;
  }

  /** Assets the run delivered, oldest first (`GET /v1/outcomes/runs/{id}/assets`). */
  async assets(runId: string): Promise<OutcomeRunAsset[]> {
    const res = await this.http.get(`/v1/outcomes/runs/${encodeURIComponent(runId)}/assets`);
    return (res.data?.assets ?? []) as OutcomeRunAsset[];
  }

  /** Results of a successful run, each with the asset it already is (`GET /v1/outcomes/runs/{id}/results`). */
  async results(runId: string): Promise<OutcomeRunResult[]> {
    const res = await this.http.get(`/v1/outcomes/runs/${encodeURIComponent(runId)}/results`);
    return (res.data?.results ?? []) as OutcomeRunResult[];
  }

  /** Save one result to Assets. Safe to repeat: the same result is always the same artifact. */
  async saveResult(runId: string, key: string): Promise<SavedOutcomeResult> {
    const res = await this.http.post(
      `/v1/outcomes/runs/${encodeURIComponent(runId)}/results/${encodeURIComponent(key)}/save`,
      {},
    );
    return res.data as SavedOutcomeResult;
  }

  /** Runs of one outcome, newest first, cursor-paginated (`GET /v1/outcomes/{slug}/runs`). */
  async listRuns(slug: string, query: ListOutcomeRunsQuery = {}): Promise<ListOutcomeRunsResponse> {
    const res = await this.http.get(`/v1/outcomes/${encodeURIComponent(slug)}/runs`, { params: query });
    const data = res.data ?? {};
    return { runs: data.runs ?? [], nextCursor: data.nextCursor ?? null };
  }

  /**
   * Server-derived state of an interactive run (`GET /v1/outcomes/runs/{id}/workspace`):
   * items in story order, every slot's chosen revision, versions and freshness,
   * active and failed invocations, next actions with estimates, spend and the
   * finish-remaining scope. 409 NOT_INTERACTIVE for a graph-walk run.
   */
  async workspace(runId: string): Promise<InteractiveWorkspace> {
    const res = await this.http.get(`/v1/outcomes/runs/${encodeURIComponent(runId)}/workspace`);
    return res.data as InteractiveWorkspace;
  }

  /**
   * Send one interactive command (`POST /v1/outcomes/runs/{id}/commands`).
   * Resolves with `{ result, workspace }` for an applied command or preview
   * (202) and for a replay of the same `clientActionId` (200, `result.replayed`).
   * A stale revision is 409 STATE_CHANGED (and the other 409 codes); the thrown
   * error's `details.workspace` is the current workspace.
   */
  async command(
    runId: string,
    command: InteractiveCommand,
    options: OutcomeCommandOptions = {}
  ): Promise<InteractiveCommandResponse> {
    const preview = 'preview' in command && command.preview === true;
    const clientActionId = options.clientActionId ?? (preview ? undefined : uuidv4());
    const body: InteractiveCommandRequest = {
      ...(clientActionId !== undefined && { clientActionId }),
      command,
    };
    const res = await this.http.post(`/v1/outcomes/runs/${encodeURIComponent(runId)}/commands`, body);
    return res.data as InteractiveCommandResponse;
  }

  /**
   * Open a revision run of a finished interactive run
   * (`POST /v1/outcomes/runs/{id}/revisions`, no body). Resolves with
   * `{ outcomeRun, statusUrl, workspace }` for a new revision (201) and for the
   * revision of that run that is already open (200, the same body). Change it
   * with the `revise` command on the returned run's id: `preview: true` returns
   * the `RevisionPlan` and writes nothing. 409 NOT_REVISABLE when the run has
   * not succeeded, 409 NOT_INTERACTIVE for a graph-walk run, 404 `not_available`
   * where revisions are not enabled.
   */
  async createRevision(runId: string): Promise<OutcomeRunRevisionResponse> {
    const res = await this.http.post(`/v1/outcomes/runs/${encodeURIComponent(runId)}/revisions`);
    return res.data as OutcomeRunRevisionResponse;
  }

  /**
   * One attempt of an interactive run
   * (`GET /v1/outcomes/runs/{id}/invocations/{invocationId}`): exact source
   * revisions, the input Whiz resolved, per-step submitted requests, served
   * model, acceptance state, timings and cost. Secrets are `[redacted]`.
   */
  async invocation(runId: string, invocationId: string): Promise<InteractiveInvocationDetail> {
    const res = await this.http.get(
      `/v1/outcomes/runs/${encodeURIComponent(runId)}/invocations/${encodeURIComponent(invocationId)}`
    );
    return res.data as InteractiveInvocationDetail;
  }

  /** The run's durable event trail, oldest first, at most 1000 (`GET /v1/outcomes/runs/{id}/events`). */
  async events(runId: string): Promise<OutcomeRunEvent[]> {
    const res = await this.http.get(`/v1/outcomes/runs/${encodeURIComponent(runId)}/events`);
    return (res.data?.events ?? []) as OutcomeRunEvent[];
  }

  /**
   * Poll a run until it reaches a terminal status (SUCCEEDED / FAILED /
   * CANCELLED) or the timeout elapses (throws {@link TimeoutError}). A FAILED
   * run resolves; check `status` and `errorCode`.
   */
  async pollUntilDone(runId: string, options: PollOutcomeRunOptions = {}): Promise<OutcomeRun> {
    const interval = options.interval ?? 2000;
    const timeout = options.timeout ?? 600_000;
    const start = Date.now();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const run = await this.getRun(runId);
      options.onUpdate?.(run);
      if (TERMINAL_OUTCOME_RUN_STATUSES.includes(run.status)) return run;
      if (Date.now() - start >= timeout) {
        throw new TimeoutError(`Outcome run ${runId} did not finish within ${timeout}ms`);
      }
      await sleep(interval);
    }
  }
}
