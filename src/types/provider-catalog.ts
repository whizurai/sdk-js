/**
 * GET /v1/model-router/provider-catalog — the provider catalogue.
 *
 * Every kie.ai and Wivy model WhizAI can run, synced daily from the
 * providers' own model lists: its use cases, status, input fields per mode
 * and published prices. A video model listed here is accepted as `model` by
 * video capabilities whose model field reads the provider catalogue. Mirrors
 * `ProviderCatalog` in @whizurai/types and the openapi schemas
 * `ProviderCatalog` / `ProviderCatalogModel` / `ProviderCatalogPrice`
 * (whizai-platform docs/provider-catalog.md). The hand-written image/text
 * catalogue is `ModelCatalog` (`GET /v1/model-router/catalog`).
 */

/** What a model can be used for. An unknown value is refused with 400. */
export type ProviderCatalogUseCase =
  | 'talking-picture'
  | 'image-to-video'
  | 'text-to-video'
  | 'text-to-image'
  | 'image-edit';

/** Hosts whose model lists are synced. */
export type ProviderCatalogHost = 'kieai' | 'wivy';

/**
 * `candidate`: runs only when named. `validated`: may be routed to.
 * `unlisted`: the provider no longer lists it. `retired`: never runs.
 */
export type ProviderCatalogStatus = 'candidate' | 'validated' | 'unlisted' | 'retired';

export type ProviderCatalogModality = 'video' | 'image' | 'audio' | '3d' | 'other';

/** Query for `GET /v1/model-router/provider-catalog`. Without `status`, only runnable models (candidate, validated) are listed. */
export interface ProviderCatalogQuery {
  useCase?: ProviderCatalogUseCase;
  host?: ProviderCatalogHost;
  status?: ProviderCatalogStatus;
}

export interface ProviderCatalogPrice {
  usd: number;
  /** What `usd` is charged per. */
  unit: 'second' | 'image' | 'video' | 'request' | 'other';
  resolution?: string;
  durationSec?: number;
  label: string;
}

export interface ProviderCatalogMode {
  mode: string;
  useCases: ProviderCatalogUseCase[];
  /** Role (image, audio, prompt, …) to the provider's input field. */
  fields: Record<string, string>;
  prices: ProviderCatalogPrice[];
}

export interface ProviderCatalogModel {
  /** `host/model`, also accepted as `model`, e.g. `kieai/bytedance/omnihuman-1-5`. */
  id: string;
  host: ProviderCatalogHost;
  /** The provider's own model id, e.g. `bytedance/omnihuman-1-5`. */
  model: string;
  title?: string;
  modality?: ProviderCatalogModality;
  status: ProviderCatalogStatus;
  /** One name for the same model on several hosts. */
  canonical?: string;
  useCases: ProviderCatalogUseCase[];
  modes: ProviderCatalogMode[];
  sourceUrl?: string;
  /** ISO date-time of the last sync of this model. */
  syncedAt?: string;
}

export interface ProviderCatalog {
  /** Bumped when the shape or a field's meaning changes. */
  version: 1;
  /** Every use case the catalogue knows. */
  useCases: ProviderCatalogUseCase[];
  /** The use case the list was filtered by, when one was asked for. */
  useCase?: ProviderCatalogUseCase;
  models: ProviderCatalogModel[];
}
