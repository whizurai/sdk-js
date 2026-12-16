/**
 * Offline tests for client.outcomes (axios mocked).
 */

import { AxiosError } from 'axios';
import {
  WhizuraiClient,
  NotFoundError,
  WhizuraiError,
  TimeoutError,
  TERMINAL_OUTCOME_RUN_STATUSES,
} from '../src/index';
import type { OutcomeRun } from '../src/index';

jest.mock('axios');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const axios = require('axios');

let responseErrorInterceptor: (err: AxiosError) => unknown;

const mockHttp = {
  defaults: { baseURL: 'http://localhost:3000' },
  interceptors: {
    request: { use: jest.fn() },
    response: {
      use: jest.fn((_onFulfilled, onRejected) => {
        responseErrorInterceptor = onRejected;
      }),
    },
  },
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
};

axios.create.mockReturnValue(mockHttp);

function makeAxiosError(status: number, data?: unknown): AxiosError {
  const err = new AxiosError('request failed');
  err.response = { status, statusText: '', data, headers: {}, config: { headers: {} } as never };
  return err;
}

function run(status: OutcomeRun['status'], extra: Partial<OutcomeRun> = {}): OutcomeRun {
  return {
    id: 'or_1',
    status,
    outcomeSlug: 'product-shot',
    outcomeVersion: '3',
    variantSlug: null,
    inputs: { prompt: 'a red bicycle' },
    result: null,
    errorMessage: null,
    errorCode: null,
    estimatedACU: 12,
    acuConsumed: null,
    startedAt: '2026-11-10T00:00:00.000Z',
    completedAt: null,
    ...extra,
  };
}

describe('client.outcomes', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new WhizuraiClient({ apiKey: 'sk_test_123', baseUrl: 'http://localhost:3000' });
  });

  it('run() posts inputs plus options to /v1/outcomes/{slug}/runs and unwraps outcomeRun', async () => {
    const handle = {
      id: 'or_1',
      status: 'PENDING',
      outcomeSlug: 'product shot',
      outcomeVersion: '3',
      variantSlug: 'square',
      estimatedACU: 12,
      startedAt: '2026-11-10T00:00:00.000Z',
      statusUrl: '/v1/outcomes/runs/or_1',
    };
    mockHttp.post.mockResolvedValueOnce({ status: 202, data: { outcomeRun: handle } });

    const out = await client.outcomes.run(
      'product shot',
      { prompt: 'a red bicycle' },
      { variant: 'square', idempotencyKey: 'k1' }
    );

    expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/product%20shot/runs', {
      variant: 'square',
      idempotencyKey: 'k1',
      inputs: { prompt: 'a red bicycle' },
    });
    expect(out).toEqual(handle);
  });

  it('run() treats an idempotent replay (200) like a new run', async () => {
    mockHttp.post.mockResolvedValueOnce({ status: 200, data: { outcomeRun: { id: 'or_1', status: 'RUNNING' } } });
    const out = await client.outcomes.run('product-shot', {});
    expect(out.id).toBe('or_1');
  });

  it('run() surfaces INSUFFICIENT_BALANCE with its purchase details', async () => {
    const body = {
      error: 'INSUFFICIENT_BALANCE',
      message: 'Not enough ACU.',
      details: { purchase: { url: 'https://app.whizur.ai/app/billing?intent=topup', canSelfServe: true } },
    };
    const err = responseErrorInterceptor(makeAxiosError(402, body));
    mockHttp.post.mockReturnValueOnce(err);
    await expect(client.outcomes.run('product-shot', {})).rejects.toMatchObject({
      code: 'INSUFFICIENT_BALANCE',
      status: 402,
      details: body,
    });
    await expect(err).rejects.toBeInstanceOf(WhizuraiError);
  });

  it('quote() posts the request to /v1/outcomes/{slug}/quote and unwraps quote', async () => {
    const quote = {
      outcomeVersion: 'v1',
      estimatedACU: 12,
      source: 'quoted',
      unlimited: false,
      availableACU: 40,
      canStart: true,
      refusal: null,
    };
    mockHttp.post.mockResolvedValueOnce({ status: 200, data: { quote } });

    const out = await client.outcomes.quote('product shot', {
      inputs: { prompt: 'a red bicycle' },
      variant: 'square',
      appId: 'app_1',
    });

    expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/product%20shot/quote', {
      inputs: { prompt: 'a red bicycle' },
      variant: 'square',
      appId: 'app_1',
    });
    expect(out).toEqual(quote);
  });

  it('drafts: create, read, change, validate, publish and next version', async () => {
    const composition = {
      steps: [{ id: 'render', capabilityId: 'image:generate', bindings: { prompt: { kind: 'creator' as const, fieldKey: 'title' } } }],
      fields: [{ fieldKey: 'title', label: 'Title', uiControl: 'text', required: true }],
      results: [{ key: 'poster', label: 'Poster', stepId: 'render', outputKey: 'image' }],
    };
    const draft = { id: 'd1', slug: 'poster', name: 'Poster', version: 'v1', status: 'draft', revision: 1, composition };

    mockHttp.post.mockResolvedValueOnce({ status: 201, data: { draft } });
    expect(await client.outcomes.createDraft({ name: 'Poster', composition })).toEqual(draft);
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcome-drafts', { name: 'Poster', composition });

    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { drafts: [draft], nextCursor: null } });
    expect(await client.outcomes.listDrafts({ limit: 5 })).toEqual({ drafts: [draft], nextCursor: null });
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/outcome-drafts', { params: { limit: 5 } });

    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { draft } });
    expect((await client.outcomes.getDraft('d1')).revision).toBe(1);
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/outcome-drafts/d1');

    mockHttp.patch.mockResolvedValueOnce({ status: 200, data: { draft: { ...draft, revision: 2 } } });
    expect((await client.outcomes.updateDraft('d1', { expectedRevision: 1, name: 'Poster 2' })).revision).toBe(2);
    expect(mockHttp.patch).toHaveBeenLastCalledWith('/v1/outcome-drafts/d1', { expectedRevision: 1, name: 'Poster 2' });

    mockHttp.post.mockResolvedValueOnce({ status: 200, data: { revision: 2, publishable: true, issues: [] } });
    expect(await client.outcomes.validateDraft('d1')).toEqual({ revision: 2, publishable: true, issues: [] });
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcome-drafts/d1/validate', {});

    const published = { slug: 'poster', version: 'v1', publishedAt: '2026-12-16T00:00:00.000Z', outcomeId: 'd1', revision: 2 };
    mockHttp.post.mockResolvedValueOnce({ status: 201, data: { published } });
    expect(await client.outcomes.publishDraft('d1', 2)).toEqual(published);
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcome-drafts/d1/publish', { expectedRevision: 2 });

    mockHttp.post.mockResolvedValueOnce({ status: 201, data: { draft: { ...draft, id: 'd2', version: 'v2' } } });
    expect((await client.outcomes.draftNextVersion('poster')).version).toBe('v2');
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcomes/poster/drafts', {});

    mockHttp.delete.mockResolvedValueOnce({ status: 204, data: '' });
    await client.outcomes.deleteDraft('d2');
    expect(mockHttp.delete).toHaveBeenLastCalledWith('/v1/outcome-drafts/d2');
  });

  it('a run carries what it delivered against what its version declared', async () => {
    const outputContract = { status: 'partial', declared: ['summary', 'document'], produced: ['summary'], missing: ['document'] };
    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { outcomeRun: { id: 'r1', status: 'SUCCEEDED', result: { summary: 's', document: null }, outputContract } } });
    const run = await client.outcomes.getRun('r1');
    expect(run.outputContract?.status).toBe('partial');
    expect(run.outputContract?.missing).toEqual(['document']);
  });

  it('generates a draft as an operation and waits for it', async () => {
    const pending = { id: 'op1', kind: 'outcome_draft_generation', status: 'pending', createdAt: '2026-12-16T00:00:00.000Z' };
    mockHttp.post.mockResolvedValueOnce({ status: 202, data: { operationId: 'op1', statusUrl: '/v1/operations/op1', operation: pending } });
    const started = await client.outcomes.generateDraft({ description: 'A poster from a product photo', idempotencyKey: 'k-12345678' });
    expect(started.operationId).toBe('op1');
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcome-drafts/generate', {
      description: 'A poster from a product photo',
      idempotencyKey: 'k-12345678',
    });

    const done = {
      ...pending,
      status: 'succeeded',
      completedAt: '2026-12-16T00:01:00.000Z',
      result: { draft: { id: 'd1', slug: 'poster', revision: 1, publishable: false }, problems: ['The result is not connected.'], missing: '' },
    };
    mockHttp.get
      .mockResolvedValueOnce({ status: 200, data: { operation: { ...pending, status: 'running' } } })
      .mockResolvedValueOnce({ status: 200, data: { operation: done } });
    const seen: string[] = [];
    const operation = await client.outcomes.waitForOperation('op1', { interval: 1, onUpdate: (o) => seen.push(o.status) });
    expect(operation).toEqual(done);
    expect(seen).toEqual(['running', 'succeeded']);
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/operations/op1');
  });

  it('a failed operation resolves, and one that does not finish in time rejects', async () => {
    const failed = { id: 'op2', kind: 'outcome_draft_generation', status: 'failed', createdAt: 'x', error: { code: 'PLANNING_FAILED', message: 'No plan.' } };
    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { operation: failed } });
    expect((await client.outcomes.waitForOperation('op2', { interval: 1 })).error?.code).toBe('PLANNING_FAILED');

    mockHttp.get.mockResolvedValue({ status: 200, data: { operation: { ...failed, status: 'running', error: undefined } } });
    await expect(client.outcomes.waitForOperation('op2', { interval: 1, timeout: 0 })).rejects.toThrow('did not finish within 0ms');
  });

  it('a stale revision and a failed publish check reject with their code and the response body', async () => {
    const conflict = { error: 'REVISION_CONFLICT', message: 'The draft is at revision 4, not 2.', details: { currentRevision: 4, expectedRevision: 2 } };
    mockHttp.patch.mockReturnValueOnce(responseErrorInterceptor(makeAxiosError(409, conflict)));
    await expect(client.outcomes.updateDraft('d1', { expectedRevision: 2, name: 'x' })).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
      status: 409,
      details: { details: { currentRevision: 4 } },
    });

    const invalid = { error: 'VALIDATION_FAILED', message: 'The draft cannot be published as it is.', details: { revision: 2, issues: [{ code: 'missing_source', message: 'Prompt has no source' }] } };
    mockHttp.post.mockReturnValueOnce(responseErrorInterceptor(makeAxiosError(422, invalid)));
    await expect(client.outcomes.publishDraft('d1', 2)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 422,
      details: { details: { issues: [{ code: 'missing_source' }] } },
    });
  });

  it('list(), get() and versions() read the published catalog', async () => {
    const summary = {
      slug: 'poster',
      name: 'Poster',
      tagline: null,
      description: null,
      category: null,
      tags: [],
      visibility: 'private',
      owned: true,
      latestVersion: 'v2',
      publishedAt: '2026-12-01T00:00:00.000Z',
      estimatedACU: 3,
    };
    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { outcomes: [summary], nextCursor: 'c1' } });
    const page = await client.outcomes.list({ scope: 'marketplace', search: 'post', limit: 5 });
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/outcomes', {
      params: { scope: 'marketplace', search: 'post', limit: 5 },
    });
    expect(page).toEqual({ outcomes: [summary], nextCursor: 'c1' });

    const detail = {
      ...summary,
      version: 'v2',
      longDescription: null,
      estimatedDuration: null,
      inputs: { fields: [{ fieldKey: 'title', type: 'text', required: true }], satisfied: [], executionValues: {} },
      results: [{ key: 'image', label: 'Image' }],
      variants: [],
    };
    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { outcome: detail } });
    expect(await client.outcomes.get('poster')).toEqual(detail);
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/outcomes/poster');

    mockHttp.get.mockResolvedValueOnce({ status: 200, data: { outcome: { ...detail, version: 'v1' } } });
    expect((await client.outcomes.get('poster', 'v1')).version).toBe('v1');
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/outcomes/poster/versions/v1');

    mockHttp.get.mockResolvedValueOnce({
      status: 200,
      data: { versions: [{ version: 'v2', publishedAt: '2026-12-01T00:00:00.000Z' }] },
    });
    expect(await client.outcomes.versions('poster')).toEqual([
      { version: 'v2', publishedAt: '2026-12-01T00:00:00.000Z' },
    ]);
    expect(mockHttp.get).toHaveBeenLastCalledWith('/v1/outcomes/poster/versions');
  });

  it('run() and quote() send outcomeVersion to pin an exact published version', async () => {
    mockHttp.post.mockResolvedValueOnce({
      status: 202,
      data: { outcomeRun: { id: 'or_9', status: 'PENDING', outcomeVersion: 'v2', statusUrl: '/v1/outcomes/runs/or_9' } },
    });
    const handle = await client.outcomes.run('poster', { title: 'x' }, { outcomeVersion: 'v2' });
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcomes/poster/runs', {
      outcomeVersion: 'v2',
      inputs: { title: 'x' },
    });
    expect(handle.outcomeVersion).toBe('v2');

    mockHttp.post.mockResolvedValueOnce({
      status: 200,
      data: {
        quote: {
          outcomeVersion: 'v2',
          estimatedACU: 3,
          source: 'quoted',
          unlimited: false,
          availableACU: 10,
          canStart: true,
          refusal: null,
        },
      },
    });
    const quote = await client.outcomes.quote('poster', { outcomeVersion: 'v2' });
    expect(mockHttp.post).toHaveBeenLastCalledWith('/v1/outcomes/poster/quote', { outcomeVersion: 'v2' });
    expect(quote.outcomeVersion).toBe('v2');
  });

  it('quote() sends an empty body when given nothing and resolves a refusal', async () => {
    const quote = {
      estimatedACU: 12,
      source: 'declared',
      unlimited: false,
      availableACU: 3,
      canStart: false,
      refusal: { code: 'INSUFFICIENT_BALANCE', message: 'Not enough ACU.' },
    };
    mockHttp.post.mockResolvedValueOnce({ status: 200, data: { quote } });
    const out = await client.outcomes.quote('product-shot');
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/product-shot/quote', {});
    expect(out.canStart).toBe(false);
    expect(out.refusal?.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('quote() maps OUTCOME_NOT_FOUND to NotFoundError', async () => {
    const err = responseErrorInterceptor(
      makeAxiosError(404, { error: 'OUTCOME_NOT_FOUND', message: 'No such outcome.' })
    );
    mockHttp.post.mockReturnValueOnce(err);
    await expect(client.outcomes.quote('missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getRun() reads /v1/outcomes/runs/{id}', async () => {
    mockHttp.get.mockResolvedValueOnce({ data: { outcomeRun: run('RUNNING') } });
    const r = await client.outcomes.getRun('or_1');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/outcomes/runs/or_1');
    expect(r.status).toBe('RUNNING');
  });

  it('getRun() maps OUTCOME_RUN_NOT_FOUND to NotFoundError', async () => {
    mockHttp.get.mockReturnValueOnce(
      responseErrorInterceptor(
        makeAxiosError(404, { error: 'OUTCOME_RUN_NOT_FOUND', message: "Outcome run 'x' was not found." })
      )
    );
    await expect(client.outcomes.getRun('x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('assets() returns the assets array, empty when absent', async () => {
    const asset = {
      id: 'a1',
      type: 'image.generated',
      storageRef: 's3://bucket/a1.png',
      metadata: null,
      tags: [],
      createdAt: '2026-11-10T00:01:00.000Z',
    };
    mockHttp.get.mockResolvedValueOnce({ data: { assets: [asset] } });
    expect(await client.outcomes.assets('or_1')).toEqual([asset]);
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/outcomes/runs/or_1/assets');

    mockHttp.get.mockResolvedValueOnce({ data: {} });
    expect(await client.outcomes.assets('or_1')).toEqual([]);
  });

  it('listRuns() passes limit/cursor and normalizes nextCursor', async () => {
    mockHttp.get.mockResolvedValueOnce({ data: { runs: [{ id: 'or_2' }] } });
    const page = await client.outcomes.listRuns('product-shot', { limit: 5, cursor: 'or_9' });
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/outcomes/product-shot/runs', {
      params: { limit: 5, cursor: 'or_9' },
    });
    expect(page).toEqual({ runs: [{ id: 'or_2' }], nextCursor: null });
  });

  it('pollUntilDone() resolves at SUCCEEDED and reports each poll', async () => {
    mockHttp.get
      .mockResolvedValueOnce({ data: { outcomeRun: run('PENDING') } })
      .mockResolvedValueOnce({ data: { outcomeRun: run('RUNNING') } })
      .mockResolvedValueOnce({
        data: { outcomeRun: run('SUCCEEDED', { result: { image: 'a1' }, completedAt: '2026-11-10T00:02:00.000Z' }) },
      });
    const seen: string[] = [];
    const done = await client.outcomes.pollUntilDone('or_1', { interval: 1, onUpdate: (r) => seen.push(r.status) });
    expect(done.status).toBe('SUCCEEDED');
    expect(done.result).toEqual({ image: 'a1' });
    expect(seen).toEqual(['PENDING', 'RUNNING', 'SUCCEEDED']);
  });

  it('pollUntilDone() resolves (does not throw) on FAILED', async () => {
    mockHttp.get.mockResolvedValueOnce({
      data: { outcomeRun: run('FAILED', { errorCode: 'STEP_FAILED', errorMessage: 'boom' }) },
    });
    const done = await client.outcomes.pollUntilDone('or_1', { interval: 1 });
    expect(done).toMatchObject({ status: 'FAILED', errorCode: 'STEP_FAILED' });
  });

  it('pollUntilDone() throws TimeoutError when the run never finishes', async () => {
    mockHttp.get.mockResolvedValue({ data: { outcomeRun: run('RUNNING') } });
    await expect(client.outcomes.pollUntilDone('or_1', { interval: 1, timeout: 0 })).rejects.toBeInstanceOf(
      TimeoutError
    );
    mockHttp.get.mockReset();
  });

  it('treats SUCCEEDED, FAILED and CANCELLED as terminal', () => {
    expect([...TERMINAL_OUTCOME_RUN_STATUSES].sort()).toEqual(['CANCELLED', 'FAILED', 'SUCCEEDED']);
  });
  it('run() forwards executionPolicy', async () => {
    mockHttp.post.mockResolvedValueOnce({ status: 202, data: { outcomeRun: { id: 'or_1', status: 'PENDING' } } });
    await client.outcomes.run('five-shot', { idea: 'a fox' }, { executionPolicy: 'review' });
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/five-shot/runs', {
      executionPolicy: 'review',
      inputs: { idea: 'a fox' },
    });
  });

  describe('interactive runs', () => {
    const workspace = { runId: 'or 1', status: 'RUNNING', mode: 'review', controlRevision: 3 };

    it('workspace() reads /v1/outcomes/runs/{id}/workspace', async () => {
      mockHttp.get.mockResolvedValueOnce({ data: workspace });
      const ws = await client.outcomes.workspace('or 1');
      expect(mockHttp.get).toHaveBeenCalledWith('/v1/outcomes/runs/or%201/workspace');
      expect(ws).toEqual(workspace);
    });

    it('command() posts the command with the given clientActionId', async () => {
      const body = { result: { controlRevision: 4, invocationIds: ['inv_1'], dispatch: true }, workspace };
      mockHttp.post.mockResolvedValueOnce({ status: 202, data: body });
      const command = {
        action: 'generate' as const,
        operation: 'image',
        targets: [{ itemId: 'it_1', sourceRevisionId: 'rev_1' }],
      };
      const out = await client.outcomes.command('or_1', command, { clientActionId: 'action-0001' });
      expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/runs/or_1/commands', {
        clientActionId: 'action-0001',
        command,
      });
      expect(out).toEqual(body);
    });

    it('command() generates a UUID clientActionId when omitted', async () => {
      mockHttp.post.mockResolvedValueOnce({ status: 202, data: { result: {}, workspace } });
      await client.outcomes.command('or_1', { action: 'pause', expectedControlRevision: 3 });
      const sent = mockHttp.post.mock.calls[0][1];
      expect(sent.command).toEqual({ action: 'pause', expectedControlRevision: 3 });
      expect(sent.clientActionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });

    it('command() sends no clientActionId for a preview', async () => {
      mockHttp.post.mockResolvedValueOnce({ status: 202, data: { result: { preview: {} }, workspace } });
      await client.outcomes.command('or_1', { action: 'finish_remaining', expectedControlRevision: 3, preview: true });
      expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/runs/or_1/commands', {
        command: { action: 'finish_remaining', expectedControlRevision: 3, preview: true },
      });
    });

    it('createRevision() posts to /v1/outcomes/runs/{id}/revisions with no body and returns the body', async () => {
      const body = {
        outcomeRun: {
          id: 'or_2',
          status: 'RUNNING',
          outcomeSlug: 'interactive-five-shot-story',
          outcomeVersion: '3',
          interactive: true,
          revisionOfRunId: 'or 1',
          startedAt: '2026-12-15T00:00:00.000Z',
        },
        statusUrl: '/v1/outcomes/runs/or_2',
        workspace: { ...workspace, runId: 'or_2', revisionOfRunId: 'or 1' },
      };
      mockHttp.post.mockResolvedValueOnce({ status: 201, data: body });
      const out = await client.outcomes.createRevision('or 1');
      expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/runs/or%201/revisions');
      expect(out).toEqual(body);
      expect(out.outcomeRun.revisionOfRunId).toBe('or 1');
    });

    it('createRevision() resolves the already-open revision (200) the same way', async () => {
      const body = { outcomeRun: { id: 'or_2', revisionOfRunId: 'or_1' }, statusUrl: '/v1/outcomes/runs/or_2', workspace };
      mockHttp.post.mockResolvedValueOnce({ status: 200, data: body });
      expect(await client.outcomes.createRevision('or_1')).toEqual(body);
    });

    it('createRevision() surfaces NOT_REVISABLE', async () => {
      const body = { error: 'NOT_REVISABLE', message: 'Only a finished run can be revised.' };
      mockHttp.post.mockReturnValueOnce(responseErrorInterceptor(makeAxiosError(409, body)));
      await expect(client.outcomes.createRevision('or_1')).rejects.toMatchObject({ code: 'NOT_REVISABLE', status: 409 });
    });

    it('command() sends no clientActionId for a revise preview', async () => {
      const edits = [{ itemId: 'it_1', slot: 'description', expectedRevisionId: 'rev_1', fields: { text: 'a fox at dusk' } }];
      const plan = { affected: [], retained: [], work: [], generate: {}, inProgress: [], blocked: [], estimateAcu: 4 };
      mockHttp.post.mockResolvedValueOnce({ status: 202, data: { result: { controlRevision: 3, preview: plan }, workspace } });
      const out = await client.outcomes.command('or_2', {
        action: 'revise',
        edits,
        expectedControlRevision: 3,
        preview: true,
      });
      expect(mockHttp.post).toHaveBeenCalledWith('/v1/outcomes/runs/or_2/commands', {
        command: { action: 'revise', edits, expectedControlRevision: 3, preview: true },
      });
      expect(out.result.preview).toEqual(plan);
    });

    it('command() generates a clientActionId for a revise without preview', async () => {
      const edits = [{ itemId: '', slot: 'input:idea', expectedRevisionId: 'rev_0', fields: { value: 'a fox learns to swim' } }];
      mockHttp.post.mockResolvedValueOnce({ status: 202, data: { result: { controlRevision: 4, preview: {} }, workspace } });
      await client.outcomes.command('or_2', { action: 'revise', edits, expectedControlRevision: 3, budgetAcu: 40 });
      const sent = mockHttp.post.mock.calls[0][1];
      expect(sent.command).toEqual({ action: 'revise', edits, expectedControlRevision: 3, budgetAcu: 40 });
      expect(sent.clientActionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });

    it('command() surfaces STATE_CHANGED with the current workspace', async () => {
      const body = { error: 'STATE_CHANGED', message: 'Refresh.', workspace };
      mockHttp.post.mockReturnValueOnce(responseErrorInterceptor(makeAxiosError(409, body)));
      await expect(
        client.outcomes.command('or_1', { action: 'retry', invocationId: 'inv_1' }, { clientActionId: 'action-0002' })
      ).rejects.toMatchObject({ code: 'STATE_CHANGED', status: 409, details: body });
    });

    it('invocation() reads one invocation', async () => {
      const detail = { invocation: { id: 'inv/1' }, acceptance: 'submitted' };
      mockHttp.get.mockResolvedValueOnce({ data: detail });
      expect(await client.outcomes.invocation('or_1', 'inv/1')).toEqual(detail);
      expect(mockHttp.get).toHaveBeenCalledWith('/v1/outcomes/runs/or_1/invocations/inv%2F1');
    });

    it('events() returns the events array, empty when absent', async () => {
      const event = {
        id: 'ev_1',
        outcomeRunId: 'or_1',
        type: 'edit_applied',
        actorType: 'api_key',
        actorId: 'k1',
        itemId: 'it_1',
        data: null,
        createdAt: '2026-11-11T00:00:00.000Z',
      };
      mockHttp.get.mockResolvedValueOnce({ data: { events: [event] } });
      expect(await client.outcomes.events('or_1')).toEqual([event]);
      expect(mockHttp.get).toHaveBeenCalledWith('/v1/outcomes/runs/or_1/events');
      mockHttp.get.mockResolvedValueOnce({ data: {} });
      expect(await client.outcomes.events('or_1')).toEqual([]);
    });
  });
});
