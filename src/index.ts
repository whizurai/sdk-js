/**
 * Whizurai TypeScript/JavaScript SDK
 *
 * Official, capability-first SDK for the Whizurai Platform. The client exposes
 * resources — `capabilities`, `runs`, `artifacts`, `outcomes`, `automations`, `files`, `speech` —
 * mirroring the platform's public REST surface (`/v1/capabilities/{id}/execute`,
 * `/v1/workflow-runs`, `/v1/artifacts`, `/v1/outcomes`, `/v1/automations`, `/v1/files`,
 * `/v1/speech/references`).
 * `triggers` is deprecated: the platform removed `/v1/triggers`.
 *
 * @example
 * ```ts
 * import { WhizuraiClient } from '@whizurai/sdk-js';
 *
 * const client = new WhizuraiClient({ apiKey: process.env.WHIZURAI_API_KEY! });
 *
 * const { run } = await client.capabilities.run('image.generate', {
 *   prompt: 'a red bicycle',
 * });
 * const done = await client.runs.pollUntilDone(run.id);
 * const artifacts = await client.runs.artifacts(done.id);
 *
 * // A published outcome, by slug:
 * const handle = await client.outcomes.run('product-shot', { prompt: 'a red bicycle' });
 * const finished = await client.outcomes.pollUntilDone(handle.id);
 * const assets = await client.outcomes.assets(finished.id);
 * ```
 */

import { AxiosInstance } from 'axios';
import { createHttpClient, DEFAULT_BASE_URL, SDK_VERSION } from './http-client';
import { CapabilitiesResource } from './resources/capabilities';
import { RunsResource } from './resources/runs';
import { ArtifactsResource } from './resources/artifacts';
import { TriggersResource } from './resources/triggers';
import { OutcomesResource } from './resources/outcomes';
import { AutomationsResource } from './resources/automations';
import { FilesResource } from './resources/files';
import { SpeechResource } from './resources/speech';
import { InferenceResource } from './resources/inference';
import { GatewayInferenceResource } from './resources/gateway-inference';
import {
  ChatCallOptions,
  ChatCompletionResponse,
  ChatParams,
  DescribeImageRequest,
  DescribeImageResponse,
  GatewayCallOptions,
  GenerateTextRequest,
  GenerateTextResponse,
  AudioEventsResponse,
  AudioTranscriptionResponse,
  DetectAudioEventsCallOptions,
  DetectAudioEventsParams,
  TranscribeCallOptions,
  TranscribeParams,
  EmbedParams,
  EmbeddingsResponse,
  HealthResponse,
  RankedRerankResponse,
  RerankCallOptions,
  RerankOutcome,
  RerankParams,
  StatusResponse,
  CatalogOperation,
  ModelCatalog,
  ProviderCatalog,
  ProviderCatalogQuery,
  VideoRouteTable,
  WhizuraiConfig,
} from './types';

export class WhizuraiClient {
  /** Execute and inspect capabilities. */
  readonly capabilities: CapabilitiesResource;
  /** Track capability runs and poll them to completion. */
  readonly runs: RunsResource;
  /** List and fetch run artifacts. */
  readonly artifacts: ArtifactsResource;
  /**
   * Manage event-driven triggers.
   * @deprecated The platform removed `/v1/triggers` (whizai-platform #1205). Use `automations`.
   */
  readonly triggers: TriggersResource;
  /** Run published outcomes by slug, poll them, read their assets, and drive interactive runs. */
  readonly outcomes: OutcomesResource;
  /** Start an outcome, capability or workflow from a run, a step, a schedule or a new primitive. */
  readonly automations: AutomationsResource;
  /** Upload the files a run takes and download files by id. */
  readonly files: FilesResource;
  /** Register a recording as a speech reference, for the engines that clone a voice. */
  readonly speech: SpeechResource;

  private readonly _http: AxiosInstance;
  private readonly _inference: InferenceResource;
  private readonly _gatewayInference: GatewayInferenceResource;
  private readonly _config: Required<Omit<WhizuraiConfig, 'inferenceBaseUrl'>> & {
    inferenceBaseUrl?: string;
  };

  constructor(config: WhizuraiConfig) {
    if (!config?.apiKey) {
      throw new Error('WhizuraiClient requires an `apiKey`.');
    }
    this._config = {
      apiKey: config.apiKey,
      baseUrl: config.baseUrl || DEFAULT_BASE_URL,
      timeout: config.timeout ?? 30_000,
      inferenceBaseUrl: config.inferenceBaseUrl || undefined,
    };

    this._http = createHttpClient(this._config);
    this.capabilities = new CapabilitiesResource(this._http);
    this.runs = new RunsResource(this._http);
    this.artifacts = new ArtifactsResource(this._http);
    this.triggers = new TriggersResource(this._http);
    this.outcomes = new OutcomesResource(this._http);
    this.automations = new AutomationsResource(this._http);
    this.files = new FilesResource(this._http);
    this.speech = new SpeechResource(this._http);
    this._inference = new InferenceResource(this._config);
    this._gatewayInference = new GatewayInferenceResource(this._http);
  }

  /**
   * Generate text through the gateway (`POST /v1/generate/text` at `baseUrl`).
   * The gateway takes the app from the key and leases the work on the fleet
   * under that app's policy: declare `metadata.priority`. Omitted `model` is
   * `chat`, fleet-required. The served model is the response's `model`, and
   * `execution` says where it ran (absent = unattributed).
   */
  generateText(params: GenerateTextRequest, options?: GatewayCallOptions): Promise<GenerateTextResponse> {
    return this._gatewayInference.generateText(params, options);
  }

  /**
   * Describe an image through the gateway (`POST /v1/images/describe` at
   * `baseUrl`). Exactly one of `image` (base64) or `imageUrl`. Synchronous and
   * byte-exact, unlike the `image:describe` capability. `model` names an exact
   * model routed to whichever fleet worker holds it; omitted, the `vision`
   * alias runs. Local vision models can be slow: set `options.timeoutMs`.
   */
  describeImage(params: DescribeImageRequest, options?: GatewayCallOptions): Promise<DescribeImageResponse> {
    return this._gatewayInference.describeImage(params, options);
  }

  /**
   * Embed text (`POST /v1/embeddings` on model-router — needs `inferenceBaseUrl`). `model` is required — there is no
   * default, so the vector space is always a deliberate choice. The response
   * carries `whizai.embedding_space`; compare vectors only within one space
   * (see {@link assertSameEmbeddingSpace}).
   */
  embed(params: EmbedParams): Promise<EmbeddingsResponse> {
    return this._inference.embed(params);
  }

  /**
   * Rerank documents against a query (`POST /v1/rerank` on model-router — needs `inferenceBaseUrl`).
   *
   * With `{ fallback: 'original-order' }` this never throws on timeout,
   * network error, 408/429 or 5xx: it resolves with `degraded: true` and the
   * documents in their original order. Other 4xx errors always throw.
   */
  rerank(params: RerankParams, options: RerankCallOptions & { fallback: 'original-order' }): Promise<RerankOutcome>;
  rerank(params: RerankParams, options?: RerankCallOptions & { fallback?: undefined }): Promise<RankedRerankResponse>;
  rerank(params: RerankParams, options?: RerankCallOptions): Promise<RerankOutcome>;
  rerank(params: RerankParams, options: RerankCallOptions = {}): Promise<RerankOutcome> {
    return this._inference.rerank(params, options);
  }

  /**
   * OpenAI-compatible chat completion (`POST /v1/chat/completions` on model-router —
   * needs `inferenceBaseUrl`). `model` is required; prefer a capability alias such as
   * `structured-extraction`. Non-streaming. The response's `model` is the concrete
   * model that answered and `execution.resolution` says how the alias resolved;
   * `execution` absent means unattributed.
   */
  chat(params: ChatParams, options?: ChatCallOptions): Promise<ChatCompletionResponse> {
    return this._inference.chat(params, options);
  }

  /**
   * Transcribe audio (`POST /v1/audio/transcriptions` on model-router — needs
   * `inferenceBaseUrl`). Exactly one of `fileUrl`, `file` (base64) or
   * `artifactId`. The response's `provider` and `model` say what served it.
   */
  transcribe(params: TranscribeParams, options?: TranscribeCallOptions): Promise<AudioTranscriptionResponse> {
    return this._inference.transcribe(params, options);
  }

  /**
   * When the audience laughed in one recording (`POST /v1/audio/events` on model-router — needs
   * `inferenceBaseUrl`). Synchronous: allow a few minutes per hour of audio.
   */
  detectAudioEvents(
    params: DetectAudioEventsParams,
    options?: DetectAudioEventsCallOptions
  ): Promise<AudioEventsResponse> {
    return this._inference.detectAudioEvents(params, options);
  }

  /** Unauthenticated gateway health check (`GET /health`). */
  async health(): Promise<HealthResponse> {
    const res = await this._http.get('/health');
    return res.data as HealthResponse;
  }

  /** Lightweight platform status (`GET /v1/status`). */
  async status(): Promise<StatusResponse> {
    const res = await this._http.get('/v1/status');
    return res.data as StatusResponse;
  }

  /**
   * The video route table (`GET /v1/model-router/video-routes`): which video
   * models a requirements-routed shot can land on, per tier, and whether the
   * router picks each automatically or only when named. Apps that price video
   * check their price list against it. Check `version` before trusting it.
   */
  async getVideoRoutes(): Promise<VideoRouteTable> {
    const res = await this._http.get('/v1/model-router/video-routes');
    return res.data as VideoRouteTable;
  }

  /**
   * The model catalogue (`GET /v1/model-router/catalog`): every model a caller
   * may pass as `model`, per operation, with the operation's default and a
   * dated provider price. `reach: 'automatic'` models may be the default;
   * `'explicit'` ones run only when named. Pass `operation` to get one
   * operation only; the platform answers 400 for an unknown one.
   */
  async getModelCatalog(operation?: CatalogOperation): Promise<ModelCatalog> {
    const res = await this._http.get(
      '/v1/model-router/catalog',
      operation ? { params: { operation } } : undefined,
    );
    return res.data as ModelCatalog;
  }

  /**
   * The provider catalogue (`GET /v1/model-router/provider-catalog`): every
   * kie.ai and Wivy model WhizAI synced from the providers' own lists, with
   * its use cases, status, input fields per mode and published prices. A
   * video model listed here may be passed as `model` to a video capability
   * that reads the provider catalogue. Without `status`, only runnable models
   * (`candidate`, `validated`) are listed. The platform answers 400 for an
   * unknown `useCase` and 503 `CATALOG_UNAVAILABLE` when it cannot read it.
   */
  async getProviderCatalog(query: ProviderCatalogQuery = {}): Promise<ProviderCatalog> {
    const params: Record<string, string> = {};
    if (query.useCase) params.useCase = query.useCase;
    if (query.host) params.host = query.host;
    if (query.status) params.status = query.status;
    const res = await this._http.get(
      '/v1/model-router/provider-catalog',
      Object.keys(params).length ? { params } : undefined,
    );
    return res.data as ProviderCatalog;
  }
}

/** Factory helper mirroring `new WhizuraiClient(config)`. */
export function createClient(config: WhizuraiConfig): WhizuraiClient {
  return new WhizuraiClient(config);
}

export const VERSION = SDK_VERSION;

export default WhizuraiClient;

// Resource classes (for advanced typing / extension).
export { CapabilitiesResource } from './resources/capabilities';
export { RunsResource } from './resources/runs';
export type { ListRunsOptions } from './resources/runs';
export { ArtifactsResource } from './resources/artifacts';
export type { ListArtifactsOptions } from './resources/artifacts';
export { TriggersResource } from './resources/triggers';
export { OutcomesResource } from './resources/outcomes';
export { AutomationsResource } from './resources/automations';
export type { AutomationScope } from './resources/automations';
export { FilesResource } from './resources/files';
export type { StoredFile, UploadFileParams, PrivateStoragePolicy } from './types/files';
export { SpeechResource } from './resources/speech';
export type { SpeechReference, RegisterSpeechReferenceParams } from './types/speech';
export type {
  RunOutcomeOptions,
  PollOutcomeRunOptions,
  PollOutcomeOperationOptions,
  OutcomeCommandOptions,
} from './resources/outcomes';
export { TERMINAL_OUTCOME_RUN_STATUSES, TERMINAL_OUTCOME_OPERATION_STATUSES } from './types/outcomes';
export { InferenceResource, rerankDegradeReason } from './resources/inference';
export { GatewayInferenceResource } from './resources/gateway-inference';

// Embedding-space guard.
export {
  assertSameEmbeddingSpace,
  embeddingSpaceOf,
  EmbeddingSpaceError,
} from './embedding-space';
export type { EmbeddingSpaceSource } from './embedding-space';
export {
  RECOMMENDED_EMBEDDING_MODEL,
  RECOMMENDED_RERANK_MODEL,
  EMBEDDINGS_MAX_INPUTS,
  RERANK_MAX_DOCUMENTS,
  STRUCTURED_EXTRACTION_MODEL,
} from './types/inference';
// Capability slug constants (values; `export type *` below carries only types).
export { SPEECH_SYNTHESIZE } from './types/speech-synthesize';
export { IMAGE_GENERATE } from './types/image-generate';
export { VIDEO_MULTI_SHOT } from './types/video-multi-shot';

// Errors.
export * from './errors';

// Types.
export type * from './types';

// Mock API builder module (developer tooling).
export * from './mock';
