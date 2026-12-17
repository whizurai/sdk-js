/**
 * Offline unit tests for the capability-first WhizuraiClient.
 *
 * axios is mocked so these run without a live platform. They assert the SDK
 * calls the correct endpoints, unwraps responses, and maps HTTP errors to the
 * typed error hierarchy.
 */

import { AxiosError } from 'axios';
import {
  WhizuraiClient,
  createClient,
  NotFoundError,
  AuthenticationError,
  ValidationError,
  RateLimitError,
  WhizuraiError,
  SPEECH_SYNTHESIZE,
} from '../src/index';
import type { SpeechSynthesizeInput, SpeechSynthesizeResult, ImageGenerateInput, ImageGenerateReference } from '../src/index';
import { IMAGE_GENERATE } from '../src/index';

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
  delete: jest.fn(),
};

axios.create.mockReturnValue(mockHttp);

const config = { apiKey: 'sk_test_123', baseUrl: 'http://localhost:3000' };

function makeAxiosError(status: number, data?: unknown): AxiosError {
  const err = new AxiosError('request failed');
  err.response = {
    status,
    statusText: '',
    data,
    headers: {},
    config: { headers: {} } as never,
  };
  return err;
}

describe('WhizuraiClient construction', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new WhizuraiClient(config);
  });

  it('builds with the five public resources', () => {
    expect(client.capabilities).toBeDefined();
    expect(client.runs).toBeDefined();
    expect(client.artifacts).toBeDefined();
    expect(client.triggers).toBeDefined();
    expect(client.outcomes).toBeDefined();
  });

  it('does NOT expose the legacy workflow surface', () => {
    expect((client as unknown as Record<string, unknown>).workflows).toBeUndefined();
    expect((client as unknown as Record<string, unknown>).workflowRuns).toBeUndefined();
    expect((client as unknown as Record<string, unknown>).generate).toBeUndefined();
  });

  it('requires an apiKey', () => {
    expect(() => new WhizuraiClient({ apiKey: '' })).toThrow(/apiKey/);
  });

  it('createClient returns an instance', () => {
    expect(createClient(config)).toBeInstanceOf(WhizuraiClient);
  });
});

describe('capabilities', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new WhizuraiClient(config);
  });

  it('list() calls GET /v1/capabilities and normalizes the envelope', async () => {
    mockHttp.get.mockResolvedValue({
      data: { capabilities: [{ id: 'c1' }], total: 1, nextCursor: 'next' },
    });
    const res = await client.capabilities.list({ status: 'published', limit: 5 });
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/capabilities', {
      params: { status: 'published', limit: 5 },
    });
    expect(res.capabilities).toHaveLength(1);
    expect(res.total).toBe(1);
    expect(res.nextCursor).toBe('next');
  });

  it('get() unwraps { capability }', async () => {
    mockHttp.get.mockResolvedValue({ data: { capability: { id: 'c1', slug: 'image.generate' } } });
    const cap = await client.capabilities.get('image.generate');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/capabilities/image.generate');
    expect(cap.id).toBe('c1');
  });

  it('run() posts to /execute with idempotency header and returns { run }', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r1', status: 'pending' } } });
    const { run } = await client.capabilities.run('c1', { prompt: 'hi' }, { idempotencyKey: 'k1' });
    expect(mockHttp.post).toHaveBeenCalledWith(
      '/v1/capabilities/c1/execute',
      { input: { prompt: 'hi' }, idempotencyKey: 'k1' },
      { headers: { 'x-idempotency-key': 'k1' } }
    );
    expect(run.id).toBe('r1');
  });

  it('run() forwards executionMode, mock, runFlags, headers and timeout', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r1', status: 'pending' } } });
    await client.capabilities.run(
      'image:edit',
      { prompt: 'hi' },
      {
        idempotencyKey: 'k1',
        executionMode: 'manual',
        mock: true,
        runFlags: { executionProfile: 'live_full', providerAttemptPolicy: { maxAttempts: 1 } },
        headers: { 'x-correlation-id': 'corr-1', Authorization: 'Bearer stolen', 'X-API-Key': 'x' },
        timeout: 5000,
      }
    );
    expect(mockHttp.post).toHaveBeenCalledWith(
      '/v1/capabilities/image%3Aedit/execute',
      {
        input: { prompt: 'hi' },
        idempotencyKey: 'k1',
        executionMode: 'manual',
        mock: true,
        runFlags: { executionProfile: 'live_full', providerAttemptPolicy: { maxAttempts: 1 } },
      },
      { headers: { 'x-correlation-id': 'corr-1', 'x-idempotency-key': 'k1' }, timeout: 5000 }
    );
  });

  it('run() sends webhookUrl as runFlags.callbackUrl, letting an explicit callbackUrl win', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r1', status: 'pending' } } });
    await client.capabilities.run('c1', {}, { webhookUrl: 'https://a.example/hook' });
    expect(mockHttp.post.mock.calls[0][1]).toEqual({
      input: {},
      runFlags: { callbackUrl: 'https://a.example/hook' },
    });
    await client.capabilities.run(
      'c1',
      {},
      { webhookUrl: 'https://a.example/hook', runFlags: { callbackUrl: 'https://b.example/hook' } }
    );
    expect(mockHttp.post.mock.calls[1][1].runFlags).toEqual({ callbackUrl: 'https://b.example/hook' });
  });

  it('run() passes an image:generate input with a reference image through unchanged', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r3', status: 'pending' } } });
    const input: ImageGenerateInput = {
      prompt: 'a cozy bar',
      size: '1024x1024',
      referenceImageBase64: 'AAAA',
      referenceImageContentType: 'image/jpeg',
      referenceStrength: 0.3,
    };
    await client.capabilities.run(IMAGE_GENERATE, { ...input });
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/capabilities/image%3Agenerate/execute', { input }, { headers: {} });
    const reported: ImageGenerateReference = { sha256: 'c'.repeat(64), strength: 0.3 };
    expect(reported.strength).toBe(0.3);
  });

  it('run() passes a qwen3-tts speech input through unchanged', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r2', status: 'pending' } } });
    const input: SpeechSynthesizeInput = {
      text: 'Chapter one.',
      engine: 'qwen3-tts',
      referenceAudioArtifactId: 'art-ref',
      referenceText: 'The exact words spoken in the reference recording.',
      seed: 7,
      priority: 'production',
    };
    await client.capabilities.run(SPEECH_SYNTHESIZE, { ...input });
    expect(mockHttp.post).toHaveBeenCalledWith(
      '/v1/capabilities/speech%3Asynthesize/execute',
      { input },
      { headers: {} }
    );

    // The result type carries the reference identity fields (nullable).
    const result: Pick<
      SpeechSynthesizeResult,
      'servedEngine' | 'servedVoice' | 'watermark' | 'referenceAudioSha256' | 'referenceTextSha256'
    > = {
      servedEngine: 'qwen3-tts',
      servedVoice: 'reference',
      watermark: null,
      referenceAudioSha256: 'a'.repeat(64),
      referenceTextSha256: null,
    };
    expect(result.servedEngine).toBe('qwen3-tts');
  });

  it('run() passes a qwen3-tts-design speech input through unchanged', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r3', status: 'pending' } } });
    const input: SpeechSynthesizeInput = {
      text: 'Good morning.',
      engine: 'qwen3-tts-design',
      voiceDescription: 'A deep, slow, gravelly older man.',
      seed: 7,
    };
    await client.capabilities.run(SPEECH_SYNTHESIZE, { ...input });
    expect(mockHttp.post).toHaveBeenCalledWith(
      '/v1/capabilities/speech%3Asynthesize/execute',
      { input },
      { headers: {} }
    );

    const result: Pick<SpeechSynthesizeResult, 'servedEngine' | 'servedVoice' | 'referenceAudioSha256'> = {
      servedEngine: 'qwen3-tts-design',
      servedVoice: 'designed',
      referenceAudioSha256: null,
    };
    expect(result.servedVoice).toBe('designed');
  });

  it('run() passes a chatterbox-vc speech input through unchanged', async () => {
    mockHttp.post.mockResolvedValue({ data: { run: { id: 'r4', status: 'pending' } } });
    const input: SpeechSynthesizeInput = {
      text: 'Not the vacuum again.',
      engine: 'chatterbox-vc',
      performanceAudioArtifactId: 'art_take',
      referenceAudioArtifactId: 'art_voice',
    };
    await client.capabilities.run(SPEECH_SYNTHESIZE, { ...input });
    expect(mockHttp.post).toHaveBeenCalledWith(
      '/v1/capabilities/speech%3Asynthesize/execute',
      { input },
      { headers: {} }
    );

    const result: Pick<SpeechSynthesizeResult, 'servedEngine' | 'servedVoice' | 'watermark' | 'referenceAudioSha256'> = {
      servedEngine: 'chatterbox-vc',
      servedVoice: 'reference',
      watermark: 'perth',
      referenceAudioSha256: 'a'.repeat(64),
    };
    expect(result.watermark).toBe('perth');
  });

  it('getRun() reads the capability-run route, not workflow-runs, and unwraps { run }', async () => {
    mockHttp.get.mockResolvedValue({ data: { run: { id: 'cr1', status: 'succeeded', result: { kind: 'coding' } } } });
    const run = await client.capabilities.getRun('cr1');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/capabilities/capability-runs/cr1');
    expect(run.status).toBe('succeeded');
    expect(run.result).toEqual({ kind: 'coding' });
  });

  it('getRun() encodes the run id', async () => {
    mockHttp.get.mockResolvedValue({ data: { id: 'a/b', status: 'running' } });
    const run = await client.capabilities.getRun('a/b');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/capabilities/capability-runs/a%2Fb');
    expect(run.status).toBe('running');
  });

  it('cancel() posts to the capability-run cancel route', async () => {
    mockHttp.post.mockResolvedValue({ data: { id: 'r1', status: 'cancelled' } });
    const res = await client.capabilities.cancel('r1');
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/capabilities/capability-runs/r1/cancel');
    expect(res.status).toBe('cancelled');
  });

  it('dryRun() derives valid from status', async () => {
    mockHttp.post.mockResolvedValue({ data: { status: 'valid', estimatedCost: 3 } });
    const res = await client.capabilities.dryRun('c1', { prompt: 'hi' });
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/capabilities/c1/dry-run', {
      input: { prompt: 'hi' },
    });
    expect(res.valid).toBe(true);
    expect(res.estimatedCost).toBe(3);
  });

  it('does not expose authoring methods', () => {
    const caps = client.capabilities as unknown as Record<string, unknown>;
    expect(caps.create).toBeUndefined();
    expect(caps.update).toBeUndefined();
    expect(caps.delete).toBeUndefined();
    expect(caps.publish).toBeUndefined();
  });
});

describe('runs', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new WhizuraiClient(config);
  });

  it('get() calls GET /v1/workflow-runs/:id', async () => {
    mockHttp.get.mockResolvedValue({ data: { id: 'r1', status: 'succeeded' } });
    const run = await client.runs.get('r1');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/workflow-runs/r1');
    expect(run.status).toBe('succeeded');
  });

  it('logs() tolerates array and { logs } shapes', async () => {
    mockHttp.get.mockResolvedValue({ data: { logs: [{ message: 'a' }] } });
    expect(await client.runs.logs('r1')).toHaveLength(1);
    mockHttp.get.mockResolvedValue({ data: [{ message: 'b' }] });
    expect(await client.runs.logs('r1')).toHaveLength(1);
  });

  it('artifacts() flattens outputs/inputs when not grouped', async () => {
    mockHttp.get.mockResolvedValue({ data: { outputs: [{ id: 'a1' }], inputs: [{ id: 'a2' }] } });
    const arts = await client.runs.artifacts('r1');
    expect(arts.map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('artifacts() asks for the grouped view by default', async () => {
    mockHttp.get.mockResolvedValue({ data: { artifacts: [{ id: 'a1', roles: ['output'] }] } });
    await client.runs.artifacts('r1');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/workflow-runs/r1/artifacts', {
      params: { grouped: '1' },
    });
  });

  it('artifacts({ grouped: false }) returns the ungrouped view with each role', async () => {
    mockHttp.get.mockResolvedValue({
      data: { outputs: [{ id: 'a1', role: 'output' }], inputs: [{ id: 'a2', role: 'input' }] },
    });
    const arts = await client.runs.artifacts('r1', { grouped: false });
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/workflow-runs/r1/artifacts', undefined);
    expect(arts.map((a) => [a.id, a.role])).toEqual([
      ['a1', 'output'],
      ['a2', 'input'],
    ]);
  });

  it('pollUntilDone() resolves once terminal', async () => {
    mockHttp.get
      .mockResolvedValueOnce({ data: { id: 'r1', status: 'running' } })
      .mockResolvedValueOnce({ data: { id: 'r1', status: 'succeeded' } });
    const run = await client.runs.pollUntilDone('r1', { interval: 1, timeout: 5000 });
    expect(run.status).toBe('succeeded');
    expect(mockHttp.get).toHaveBeenCalledTimes(2);
  });

  it('pollUntilDone() times out', async () => {
    mockHttp.get.mockResolvedValue({ data: { id: 'r1', status: 'running' } });
    await expect(client.runs.pollUntilDone('r1', { interval: 1, timeout: 0 })).rejects.toThrow(
      /did not complete/
    );
  });
});

describe('artifacts', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new WhizuraiClient(config);
  });

  it('list() maps count to total', async () => {
    mockHttp.get.mockResolvedValue({ data: { artifacts: [{ id: 'a1' }], count: 1 } });
    const res = await client.artifacts.list({ runId: 'r1' });
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/artifacts', { params: { runId: 'r1' } });
    expect(res.total).toBe(1);
    expect(res.count).toBe(1);
  });

  it('get() calls GET /v1/artifacts/:id', async () => {
    mockHttp.get.mockResolvedValue({ data: { id: 'a1', type: 'image' } });
    const art = await client.artifacts.get('a1');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/artifacts/a1');
    expect(art.type).toBe('image');
  });
});

describe('artifacts.download credential handling', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.resetAllMocks();
    axios.create.mockReturnValue(mockHttp);
    client = new WhizuraiClient(config);
  });

  it('does not send the platform key to a foreign origin', async () => {
    mockHttp.get.mockResolvedValueOnce({
      data: { id: 'a1', url: 'https://storage.example.net/a.wav?sig=x' },
    });
    axios.get.mockResolvedValue({ data: new ArrayBuffer(4) });
    const buf = await client.artifacts.download('a1');
    expect(buf.byteLength).toBe(4);
    // Only the metadata lookup used the authenticated client.
    expect(mockHttp.get).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledWith('https://storage.example.net/a.wav?sig=x', {
      responseType: 'arraybuffer',
      headers: {},
    });
  });

  it('uses the authenticated client for a relative or same-origin URL', async () => {
    mockHttp.get
      .mockResolvedValueOnce({ data: { id: 'a1', url: '/v1/artifacts/a1/content' } })
      .mockResolvedValueOnce({ status: 200, data: new ArrayBuffer(2) })
      .mockResolvedValueOnce({ data: { id: 'a2', url: 'http://localhost:3000/files/a2' } })
      .mockResolvedValueOnce({ status: 200, data: new ArrayBuffer(3) });
    expect((await client.artifacts.download('a1')).byteLength).toBe(2);
    expect((await client.artifacts.download('a2')).byteLength).toBe(3);
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('follows a redirect off the gateway without credentials', async () => {
    mockHttp.get
      .mockResolvedValueOnce({ data: { id: 'a1', url: '/v1/artifacts/a1/content' } })
      .mockResolvedValueOnce({ status: 302, headers: { location: 'https://cdn.example.net/x' } });
    axios.get.mockResolvedValue({ data: new ArrayBuffer(5) });
    expect((await client.artifacts.download('a1')).byteLength).toBe(5);
    expect(axios.get).toHaveBeenCalledWith('https://cdn.example.net/x', {
      responseType: 'arraybuffer',
      headers: {},
    });
  });

  it('maps a foreign-origin failure to a typed error', async () => {
    mockHttp.get.mockResolvedValueOnce({ data: { id: 'a1', url: 'https://s.example.net/a' } });
    axios.get.mockRejectedValue(makeAxiosError(403, 'denied'));
    await expect(client.artifacts.download('a1')).rejects.toBeInstanceOf(WhizuraiError);
  });
});

describe('triggers', () => {
  let client: WhizuraiClient;
  beforeEach(() => {
    jest.clearAllMocks();
    client = new WhizuraiClient(config);
  });

  it('list() returns { triggers, count }', async () => {
    mockHttp.get.mockResolvedValue({ data: { triggers: [{ id: 't1' }], count: 1 } });
    const res = await client.triggers.list();
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/triggers', { params: {} });
    expect(res.count).toBe(1);
  });

  it('create() posts to /v1/triggers', async () => {
    mockHttp.post.mockResolvedValue({ data: { id: 't1', name: 'T', enabled: true } });
    const t = await client.triggers.create({
      name: 'T',
      eventType: 'artifact.created',
      actionType: 'execute_capability',
      actionConfig: { capabilityId: 'c1' },
    });
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/triggers', expect.objectContaining({ name: 'T' }));
    expect(t.id).toBe('t1');
  });

  it('update() puts to /v1/triggers/:id', async () => {
    mockHttp.put.mockResolvedValue({ data: { id: 't1', enabled: false } });
    const t = await client.triggers.update('t1', { enabled: false });
    expect(mockHttp.put).toHaveBeenCalledWith('/v1/triggers/t1', { enabled: false });
    expect(t.enabled).toBe(false);
  });

  it('delete() resolves to undefined', async () => {
    mockHttp.delete.mockResolvedValue({ data: { message: 'ok' } });
    await expect(client.triggers.delete('t1')).resolves.toBeUndefined();
    expect(mockHttp.delete).toHaveBeenCalledWith('/v1/triggers/t1');
  });

  it('test() posts to /v1/triggers/:id/test', async () => {
    mockHttp.post.mockResolvedValue({ data: { success: true } });
    const res = await client.triggers.test('t1', { artifact: { id: 'x' } });
    expect(mockHttp.post).toHaveBeenCalledWith('/v1/triggers/t1/test', { artifact: { id: 'x' } });
    expect(res.success).toBe(true);
  });

  it('health() and status() hit the right paths', async () => {
    mockHttp.get.mockResolvedValueOnce({ data: { status: 'healthy' } });
    expect((await client.health()).status).toBe('healthy');
    expect(mockHttp.get).toHaveBeenCalledWith('/health');
    mockHttp.get.mockResolvedValueOnce({ data: { status: 'operational', version: '0.2.0' } });
    expect((await client.status()).version).toBe('0.2.0');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/status');
  });

  it('getVideoRoutes() reads the model-router video route table', async () => {
    const table = {
      version: 1,
      tierOrder: ['standard', 'directed'],
      tiers: {
        standard: { defaultModel: null, automaticModels: [] },
        directed: { defaultModel: 'bytedance/seedance-2-5', automaticModels: ['bytedance/seedance-2-5'] },
      },
      models: [{ model: 'bytedance/seedance-2-5', routeTier: 'directed', lifecycle: 'validated', reach: 'automatic' }],
    };
    mockHttp.get.mockResolvedValueOnce({ data: table });
    expect(await client.getVideoRoutes()).toEqual(table);
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/model-router/video-routes');
  });

  it('getModelCatalog() reads the model catalogue', async () => {
    const catalog = {
      version: '2026-11-25.1',
      operations: [
        {
          operation: 'image_generate',
          default: 'gpt-image-2',
          models: [
            {
              id: 'gpt-image-2',
              label: 'GPT Image 2',
              provider: 'openai',
              lifecycle: 'validated',
              reach: 'automatic',
              quality: 'standard',
              price: { unit: 'image', usd: 0.04, pricedAt: '2026-11-25', source: 'https://example.com/pricing' },
            },
          ],
        },
      ],
    };
    mockHttp.get.mockResolvedValueOnce({ data: catalog });
    expect(await client.getModelCatalog()).toEqual(catalog);
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/model-router/catalog', undefined);
  });

  it('getModelCatalog(operation) filters by operation', async () => {
    mockHttp.get.mockResolvedValueOnce({ data: { version: '1', operations: [] } });
    await client.getModelCatalog('image_edit');
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/model-router/catalog', { params: { operation: 'image_edit' } });
  });

  it('getProviderCatalog() reads the provider catalogue', async () => {
    const catalog = {
      version: 1,
      useCases: ['talking-picture', 'image-to-video', 'text-to-video', 'text-to-image', 'image-edit'],
      models: [
        {
          id: 'kieai/bytedance/omnihuman-1-5',
          host: 'kieai',
          model: 'bytedance/omnihuman-1-5',
          status: 'candidate',
          useCases: ['talking-picture'],
          modes: [
            {
              mode: 'default',
              useCases: ['talking-picture'],
              fields: { image: 'image_url', audio: 'audio_url' },
              prices: [{ usd: 0.14, unit: 'second', label: '720p' }],
            },
          ],
        },
      ],
    };
    mockHttp.get.mockResolvedValueOnce({ data: catalog });
    expect(await client.getProviderCatalog()).toEqual(catalog);
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/model-router/provider-catalog', undefined);
  });

  it('getProviderCatalog(query) passes useCase, host and status', async () => {
    mockHttp.get.mockResolvedValueOnce({ data: { version: 1, useCases: [], models: [] } });
    await client.getProviderCatalog({ useCase: 'talking-picture', host: 'wivy', status: 'validated' });
    expect(mockHttp.get).toHaveBeenCalledWith('/v1/model-router/provider-catalog', {
      params: { useCase: 'talking-picture', host: 'wivy', status: 'validated' },
    });
  });
});

describe('error normalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Re-create client so the response interceptor is captured fresh.
    new WhizuraiClient(config);
  });

  it('maps 404 to NotFoundError with a "not found" message', () => {
    const err = responseErrorInterceptor(makeAxiosError(404, {})) as Promise<never>;
    return expect(err).rejects.toMatchObject({
      name: 'NotFoundError',
      status: 404,
    }).then(() =>
      expect(err.catch((e) => (e as Error).message)).resolves.toMatch(/not found/i)
    );
  });

  it('maps statuses to the typed hierarchy', async () => {
    await expect(
      responseErrorInterceptor(makeAxiosError(401)) as Promise<never>
    ).rejects.toBeInstanceOf(AuthenticationError);
    await expect(
      responseErrorInterceptor(makeAxiosError(404)) as Promise<never>
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      responseErrorInterceptor(makeAxiosError(422)) as Promise<never>
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      responseErrorInterceptor(makeAxiosError(429)) as Promise<never>
    ).rejects.toBeInstanceOf(RateLimitError);
    await expect(
      responseErrorInterceptor(makeAxiosError(500)) as Promise<never>
    ).rejects.toBeInstanceOf(WhizuraiError);
  });

  it('prefers the server-provided message', async () => {
    await expect(
      responseErrorInterceptor(makeAxiosError(400, { error: { message: 'bad input' } })) as Promise<never>
    ).rejects.toThrow('bad input');
  });
});
