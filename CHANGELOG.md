# Changelog

## 3.32.0

### Added

- `responseFormat` on `generateText()` and `describeImage()`: `{ "type": "json_object" }` or a JSON schema, forwarded
  to the fleet runtime. Use it when the answer is parsed. Needs a platform with the matching gateway change;
  an older gateway ignores it. Type `GatewayResponseFormat`. Mirrors `@whizurai/types` 1.35.0.

## 3.31.0

### Added

- `client.detectAudioEvents({ file }, { timeoutMs? })` calls model-router's `POST /v1/audio/events`:
  when the audience laughed in one recording (`events[]` with `kind`, `start`, `end`, `confidence`).
  Types `AudioEvent`, `AudioEventsRequest`, `AudioEventsResponse`, `DetectAudioEventsParams` and
  `DetectAudioEventsCallOptions`. Mirrors `@whizurai/types` 1.34.0.

## 3.30.0

### Added

- `client.getProviderCatalog({ useCase?, host?, status? })` reads
  `GET /v1/model-router/provider-catalog` (whizai-platform #1336): every kie.ai and Wivy model
  WhizAI synced from the providers' lists, with use cases, status, input fields per mode and
  prices. Without `status`, only runnable models (`candidate`, `validated`) are listed.
- Types `ProviderCatalog`, `ProviderCatalogModel`, `ProviderCatalogMode`, `ProviderCatalogPrice`,
  `ProviderCatalogQuery`, `ProviderCatalogUseCase`, `ProviderCatalogHost`, `ProviderCatalogStatus`
  and `ProviderCatalogModality`. They mirror `@whizurai/types` 1.33.0.

## 3.29.0

### Added

- `client.outcomes.generateDraft({ description, idempotencyKey? })` starts planning a draft from a
  description and returns `{ operationId, statusUrl, operation }` at once.
  `client.outcomes.getOperation(id)` reads the operation and
  `client.outcomes.waitForOperation(id, { interval?, timeout? })` polls it until it is `succeeded`,
  `failed` or `cancelled`.
- A `succeeded` operation carries `result.draft` (`id`, `slug`, `revision`, `publishable`),
  `result.problems` (what stops a publish) and `result.missing` (what no capability does). The
  platform never publishes or runs the draft. A `failed` operation resolves with `error`.
- Starting needs `outcomes.write`; reading needs `outcomes.read`. Too many unfinished operations
  reject with `code: 'PLANNING_LIMIT'` (429); a key reused with another description rejects with
  `code: 'IDEMPOTENCY_KEY_REUSED'` (409).
- Types `GenerateOutcomeDraftRequest`, `GenerateOutcomeDraftResponse`, `OutcomeOperation`,
  `OutcomeOperationStatus`, `GeneratedOutcomeDraft` and `TERMINAL_OUTCOME_OPERATION_STATUSES`.
  They mirror `@whizurai/types` 1.32.0 (whizai-platform Stage 2d).
- `OutcomeRun.outputContract` (`OutcomeOutputContract`): which declared results a finished run
  delivered. `status` is `satisfied`, `partial` (some results have no value; `missing` names them;
  the run still succeeded), `unsatisfied` or `undeclared`. A run that produced none of its declared
  results is now `FAILED` with `errorCode: 'OUTPUT_CONTRACT_UNSATISFIED'` (whizai-platform Stage 2e).

## 3.28.0

### Added

- Outcome drafts on `client.outcomes`: `createDraft({ name, composition, slug?, metadata? })`,
  `listDrafts()`, `getDraft(id)`, `updateDraft(id, { expectedRevision, ... })`, `deleteDraft(id)`,
  `validateDraft(id)`, `publishDraft(id, expectedRevision)` and `draftNextVersion(slug)`.
- A draft carries `revision`. `updateDraft` and `publishDraft` name the revision last read; a stale
  one rejects with `code: 'REVISION_CONFLICT'` (409) and nothing is written. A draft that does not
  pass the publish check rejects with `code: 'VALIDATION_FAILED'` (422). In both cases
  `error.details` is the response body (`details.currentRevision`, `details.issues`).
- Types `OutcomeComposition`, `OutcomeBindingSource`, `OutcomeDraft`, `OutcomeDraftValidation`,
  `OutcomeDraftIssue`, `PublishedOutcomeVersion` and the request shapes. They mirror
  `@whizurai/types` 1.31.0 (whizai-platform Stage 2c). The draft routes need `outcomes.read`,
  `outcomes.write` or `outcomes.publish` by name; a new app's keys hold only the first.
- A composition field may carry `type`, `validation` and `semanticHints`. A draft the dashboard
  builder wrote reads back with a composition; it is `null` only when the draft holds something a
  composition cannot carry.

## 3.27.0

### Added

- `client.outcomes.list({ scope, search, visibility, limit, cursor })`: published outcomes the key
  can run, its organization's or the marketplace's (`GET /v1/outcomes`).
- `client.outcomes.get(slug, version?)`: one outcome's inputs (`inputs.fields`) and declared
  results, at the latest published version or at the one named.
- `client.outcomes.versions(slug)`: every published version, newest first.
- Types `OutcomeSummary`, `OutcomeDetail`, `OutcomeInputs`, `OutcomeInputField`,
  `OutcomeVersionSummary`, `ListOutcomesQuery`, `ListOutcomesResponse`. They mirror
  `@whizurai/types` 1.30.0 (whizai-platform Stage 2b). `list` and `get` need the `catalog.read`
  scope; `versions` and `get` with a version need `outcomes.read`.

## 3.26.0

### Added

- `client.outcomes.run(slug, inputs, { outcomeVersion })` and
  `client.outcomes.quote(slug, { outcomeVersion })`: run or quote an exact published version
  (`v3`) instead of the latest. A version that was never published is 404
  `OUTCOME_VERSION_NOT_FOUND`.
- `OutcomeRunQuote.outcomeVersion`: the version a quote priced, so a quote and the run that
  follows can be pinned to the same one. Types mirror `@whizurai/types` 1.29.0
  (whizai-platform Stage 2a).

## 3.25.0

### Added

- `client.outcomes.createRevision(runId)` (`POST /v1/outcomes/runs/{id}/revisions`): opens a
  revision run of a finished interactive run, or returns the one already open. Returns
  `OutcomeRunRevisionResponse` (`{ outcomeRun, statusUrl, workspace }`).
- The `revise` interactive command (`ReviseCommand`, `RevisionEdit`): several edits, their effect
  and their authorization as one step. `result.preview` is a `RevisionPlan` with and without
  `preview: true`; a preview writes nothing and takes no `clientActionId`.
- `OutcomeRun` gains `revisionOfRunId`, `revisions` (`OutcomeRunRevisionRef[]`) and `revisable`.
  `InteractiveWorkspace` gains `results` (`InteractiveResultView[]`), `revisionOfRunId` and
  `features.revisions`. New `InteractiveStageKind` (`image`, `video`, `json`, `file`) and the
  error code `NOT_REVISABLE`. Types mirror `@whizurai/types` 1.28.0 (whizai-platform #1301).

### Changed

- `InteractiveWorkspace.plan` and `InteractiveWorkspace.assembly` are now `| null`: a definition
  that declares its items has no plan, and a run that returns named results has no assembly.
  TypeScript callers that read either must check for null.

## 3.24.0

### Added

- The model catalogue covers `text`: `CatalogOperation` gains `text`, whose default `local-text` runs
  on WhizAI's own hardware (whizai-platform #1269).

## 3.23.0

### Added

- `speech:synthesize@v4`: `SpeechEngine` gains `chatterbox-vc` (speech to speech) and
  `SpeechSynthesizeInput` gains `performanceAudioArtifactId`: a recorded performance re-spoken
  in the voice of `referenceAudioArtifactId`. `text` is then the words of the performance. The
  result reports `servedVoice: "reference"`, `watermark: "perth"` and the reference's
  `referenceAudioSha256`. Types mirror `@whizurai/types` 1.26.0 (whizai-platform #1249).

## 3.22.0

### Added

- `client.outcomes.quote(slug, { inputs?, variant?, appId? })` (`POST /v1/outcomes/{slug}/quote`):
  what a run would hold from the balance and whether it would start now, without starting
  it. Returns `OutcomeRunQuote`. Types `QuoteOutcomeRequest`, `QuoteOutcomeResponse`,
  `OutcomeRunQuote`, `OutcomeQuoteSource`, `OutcomeQuoteRefusal` mirror `@whizurai/types`
  1.25.0 (whizai-platform #1246).

## 3.21.0

### Added

- `client.speech.registerReference({ data, name })` (`POST /v1/speech/references`): register a
  PCM WAV as an Artifact of the key's application and get the id to send as
  `referenceAudioArtifactId`. Idempotent per application and per recording; the Artifact does
  not expire. Types `SpeechReference`, `RegisterSpeechReferenceParams` mirror
  `@whizurai/types` 1.24.0.

## 3.20.0

### Added

- `speech:synthesize@v3`: `SpeechEngine` gains `qwen3-tts-design` and `SpeechSynthesizeInput`
  gains `voiceDescription` (a voice made from a description; `servedVoice` is `designed`).
  Types mirror `@whizurai/types` 1.23.0 (whizai-platform #1244).

## 3.18.0

### Added

- Automations can start when a result is saved to Assets: the `saved_asset` source, the
  `asset.saved` event and the `asset` mapping.
- Automations can start when a step succeeds (`step` source, `step.succeeded`), on a schedule
  (`schedule` source, `schedule.fired`, `schedule` mapping, `Automation.nextRunAt`) and when a
  primitive is created (`primitive` source, `primitive.created`, `primitive` mapping). Target
  versions list their `steps` and say whether they are `reviewable`.
- One-shots over one exact capability or workflow run (`capability_run`, `workflow_run`);
  `client.automations.runSource(runId)` (`GET /v1/automations/run-source/:runId`) says what a
  run page can be used as. Types mirror `@whizurai/types` 1.21.0.

### Deprecated

- `client.triggers` / `TriggersResource`: the platform removed `/v1/triggers`
  (whizai-platform #1205). Use `client.automations`. Removed in the next major version.

## 3.17.0

### Added

- Automations can run a capability or a workflow: `AutomationAction` is now a union of
  `run_outcome`, `run_capability` and `run_workflow`; check `type` before reading `outcomeId`.
  `AutomationTarget`, `AutomationChildRun`, `OutcomeRun.automation`.
- Automations can start from a capability's or a workflow's runs (`AutomationSource`).
- `client.automations.targets(kind, { target })`. Types mirror `@whizurai/types` 1.20.0.

## 3.16.0

### Added

- `client.automations`: rules that start an outcome when another finishes, one-shots
  over one exact run, executions, retry, test and the app's daily budget
  (`/v1/automations`). Types mirror `@whizurai/types` 1.19.0.

## 3.15.0

### Added

- `client.files`: `upload({ data, filename, contentType })` (`POST /v1/files`), `get(id)` and
  `download(id)`. Pass an uploaded file's `id` or `url` as a file or image input of a run.
  Types: `StoredFile`, `UploadFileParams` (mirroring `@whizurai/types` 1.18.0).

## 3.14.0

### Added

- `outcomes.results(runId)` and `outcomes.saveResult(runId, key)`: list a successful
  run's results and save one to Assets. Saving is idempotent. Types
  `OutcomeRunResult`, `SavedOutcomeResult`; `OutcomeRun.appId`.

### Fixed

- `artifacts.list` `total` is every matching artifact, not the page length.

## 3.13.0

### Added

- `client.getModelCatalog(operation?)` for `GET /v1/model-router/catalog`: every
  model a caller may pass as `model`, per operation (`image_generate`,
  `image_edit`), with the operation's default, each model's lifecycle, reach,
  quality and dated provider price. Types: `ModelCatalog`,
  `CatalogOperationView`, `CatalogModel`, `CatalogOperation`, `CatalogPrice`,
  `CatalogLifecycle`, `CatalogReach`, `CatalogQuality`, `CatalogProvider`
  (mirroring `@whizurai/types` 1.16.0).

## 3.12.0

### Added

- `capabilities.runEvents(runId, { after?, signal?, maxReconnects? })`: an async iterator over
  a capability run's live events (`GET /v1/capabilities/capability-runs/:runId/events`,
  Server-Sent Events). Yields every chunk the worker streams, in order (`{type:'chunk', seq,
  chunks}`), then `{type:'end', status}`. A dropped connection resumes from the last `seq`
  with `Last-Event-ID`; 4xx refusals are not retried. Node.js only. Used for live native
  coding turns (`coding_progress`, `coding_file` chunks).

## 3.11.0

### Added

- `capabilities.getRun(runId)`: reads a capability run
  (`GET /v1/capabilities/capability-runs/:runId`) by the id `capabilities.run()` returned.
  `runs.get()` reads workflow runs and answers 404 for that id, so a caller polling a
  capability run with it could never see it finish (TTS native staff builds, 2026-11-23).

## 3.10.0

### Added

- `ExecutionPolicy` gains `'hosted-first'` (whizai-platform#1040): under the same opt-in as
  `fleet-then-hosted`, the app's hosted chain answers first and the fleet runs only if it does
  not. Honoured by `chat`, `generateText` and `describeImage`. Types mirror `@whizurai/types` 1.13.0.

## 3.9.0

### Added

- `GenerateTextExecution.provider_credits`: what the provider said it billed (kie.ai
  `credits_consumed`), null when unknown (whizai-platform#995).
- `ExecutionPolicy` `'fleet-then-hosted'` is honoured by `describeImage()` too, under its own
  opt-in (whizai-platform#996); `DescribeImageResponse.metadata` documents the hosted
  attribution. A hosted provider may now be `kieai` (Gemini through kie.ai), not `gemini`.
  Types mirror `@whizurai/types` 1.11.0.

## 3.8.0

### Added

- `ExecutionPolicy` gains `'fleet-then-hosted'` (whizai-platform#993): the fleet first, as
  `fleet-required`; after a fleet decline, an app opted in on WhizAI's side may have an
  `interactive` text request answered by a hosted model. Any other app or class: exactly
  `fleet-required`.
- `GenerateTextExecution` / `ChatExecution` document `execution: 'hosted'` and the hosted
  attribution fields (`provider`, `served_model`, `fleet_declined_reason`, `hosted_fallback`,
  `cost_usd`). Types mirror `@whizurai/types` 1.10.0.

## 3.7.0

### Added

- Interactive outcome runs on `client.outcomes` (whizai-platform#905):
  `workspace(runId)` (`GET /v1/outcomes/runs/{id}/workspace`),
  `command(runId, command, { clientActionId })` (`POST /v1/outcomes/runs/{id}/commands`;
  a UUID `clientActionId` is generated when omitted, and none is sent for a
  `preview: true` command), `invocation(runId, invocationId)`
  (`GET /v1/outcomes/runs/{id}/invocations/{invocationId}`) and `events(runId)`
  (`GET /v1/outcomes/runs/{id}/events`).
- `run()` accepts `executionPolicy: 'automatic' | 'review'`; `OutcomeRun.interactive`.
- Types mirror `@whizurai/types` 1.9.0: `InteractiveCommand` and its members,
  `InteractiveCommandRequest`/`Result`/`Response`, `InteractiveWorkspace` and its
  views, `InteractiveInvocationDetail`, `OutcomeRunEvent`, `OutcomeExecutionPolicy`.
  The mirror also picks up 1.8.0's `APP_MISMATCH` / `APP_NOT_FOUND` run error codes.

## 3.6.0

### Added

- `client.outcomes` (`OutcomesResource`) for running published outcomes by slug:
  `run(slug, inputs, options?)` (`POST /v1/outcomes/{slug}/runs`; options
  `appId`, `variant`, `idempotencyKey`, `customerId`), `getRun(id)`
  (`GET /v1/outcomes/runs/{id}`), `assets(id)` (`GET /v1/outcomes/runs/{id}/assets`),
  `listRuns(slug, { limit, cursor })` (`GET /v1/outcomes/{slug}/runs`) and
  `pollUntilDone(id, { interval, timeout, onUpdate })`, which stops at
  `SUCCEEDED` / `FAILED` / `CANCELLED` and throws `TimeoutError` past `timeout`.
  Types mirror `@whizurai/types` 1.7.0: `OutcomeRun`, `OutcomeRunHandle`,
  `OutcomeRunStatus`, `TERMINAL_OUTCOME_RUN_STATUSES`, `OutcomeRunAsset`,
  `OutcomeRunSummary`, `ListOutcomeRunsResponse`, `RunOutcomeRequest`,
  `OutcomeErrorResponse`.

### Fixed

- The `User-Agent` version (`SDK_VERSION`) read 3.4.0 in 3.5.0; it now tracks
  the package version.

## 3.5.0

### Added

- Typed `image:generate@v4` input: `IMAGE_GENERATE`, `ImageGenerateInput`,
  `ImageGenerateReference` (mirroring `@whizurai/types` 1.6.0). v4 adds an
  optional reference image (`referenceImageUrl` | `referenceImageArtifactId` |
  `referenceImageBase64` + `referenceImageContentType`, with `referenceStrength`
  0.05-0.95), honoured on the local fleet as img2img. No new method: run it with
  `client.capabilities.run(IMAGE_GENERATE, { ...input })`.

## 3.4.0

### Added

- `client.getVideoRoutes()` for `GET /v1/model-router/video-routes`: which
  video models a requirements-routed shot can land on, per route tier, and
  whether the router picks each automatically or only when named. Types:
  `VideoRouteTable`, `VideoRouteTableEntry`, `VideoRouteTierSummary`,
  `VideoRouteTier`, `VideoRouteReach` (mirroring `@whizurai/types` 1.5.0).

## 3.3.0

### Added

- `client.generateText(params, options?)` for the gateway's
  `POST /v1/generate/text` and `client.describeImage(params, options?)` for
  `POST /v1/images/describe`. Both go to `baseUrl` (the api-gateway), not
  model-router: the gateway takes the app from the key, rate-limits, and leases
  the work on the fleet under that app's policy. Declare `metadata.priority`
  (`interactive` only where a person waits and the app's policy grants it).
  `describeImage` takes exactly one of `image` (base64) or `imageUrl`; `model`
  names an exact model, omitted runs the `vision` alias. `options.timeoutMs`
  sets the HTTP timeout for that call. Responses are the wire shape. Types:
  `GenerateTextRequest`, `GenerateTextResponse`, `GenerateTextExecution`,
  `DescribeImageRequest`, `DescribeImageResponse`, `GatewayRequestMetadata`,
  `GatewayCallOptions`, `PriorityClass`, `GatewayReasoningEffort`
  (mirroring `@whizurai/types/gateway-inference` 1.4.0).
- Typed `speech:synthesize` shapes: `SPEECH_SYNTHESIZE`, `SpeechSynthesizeInput`,
  `SpeechSynthesizeResult`, `SpeechEngine`, `SpeechPriority`, `SpeechWarning`.
  No new endpoint: run it with `client.capabilities.run(SPEECH_SYNTHESIZE, input)`.
- `client.capabilities.cancel(runId)` for the existing
  `POST /v1/capabilities/capability-runs/:runId/cancel`. It marks the run and
  cancels its workflow run best-effort.
- `speech:synthesize` results carry word timing for read-along: `words`
  (`SpeechWordTiming[]`: `startMs`, `endMs`, `charStart`, `charEnd` in the text
  as sent; no word text) and `timing` (`SpeechTimingProvenance`: `engine` or
  `aligned`, the aligner model, a confidence). Optional and nullable: absent
  from older platforms, `null` when no timing was established.
- `speech:synthesize` third engine `qwen3-tts` (Qwen3-TTS 1.7B Base, voice
  cloning). `SpeechEngine` gains `'qwen3-tts'`; `SpeechSynthesizeInput` gains
  `referenceText` (the exact transcript of the reference recording). For
  `qwen3-tts`, `referenceAudioArtifactId` and `referenceText` are required and
  `voice`, `speed`, `exaggeration`, `cfgWeight` are refused; `referenceText` is
  refused for the other engines. The platform enforces this (400
  `invalid_option`); the SDK does not validate capability input.
- `SpeechSynthesizeResult` gains `referenceAudioSha256` and
  `referenceTextSha256` (`string | null`): hashes of the reference audio and
  transcript the worker actually used. `null` when no reference was used;
  never `null` for `qwen3-tts`. `servedVoice` is `reference` and `watermark` is
  `null` for `qwen3-tts`.
- `client.transcribe(params, options?)` for model-router's
  `POST /v1/audio/transcriptions` (needs `inferenceBaseUrl`). Exactly one of
  `fileUrl`, `file` (base64) or `artifactId`; `model`, `language`, `prompt`,
  `responseFormat`, `temperature`, `timestampGranularities`, `provider`,
  `metadata` map to the snake_case wire. `options` sends `x-execution-policy`,
  `x-priority` and `x-request-timeout-ms` like `chat()`. A `202` (only with
  `metadata.idempotencyKey`) rejects with code `TRANSCRIPTION_PENDING` and
  `details: { jobId, state }`. Types: `TranscribeParams`,
  `TranscribeCallOptions`, `AudioTranscriptionRequest`,
  `AudioTranscriptionResponse`, `AudioTranscriptionPending`,
  `TranscriptionSegment`, `TranscriptionResponseFormat`.

### Fixed

- The default `baseUrl` is now `https://api.whizur.ai`. It was
  `https://api.whizurai.com`, which does not resolve, so a client created without
  `baseUrl` could not connect.
- `SPEECH_SYNTHESIZE` and `VIDEO_MULTI_SHOT` are now exported as values from
  the package root. They were only reachable as types (`export type *`), so
  `capabilities.run(SPEECH_SYNTHESIZE, ...)` did not compile against 3.2.0.

## 3.2.1

### Fixed

- `artifacts.download()` sent the platform's `Authorization` / `X-API-Key` to whatever host the
  artifact URL named. Object storage rejects that (MinIO: `400 invalid header: authorization`), so
  every download from `api.minio.cheddarwhizzy.com` failed, and a foreign host would have received
  the key. Credentials now go only to the gateway's own origin. Any other absolute URL is fetched
  bare, and a redirect off the gateway is followed without them. (Ported from draft #12.)

## 3.2.0 (unreleased)

### Added

- `capabilities.run()` options the platform's execute endpoint reads but the SDK
  could not send: `executionMode`, `runFlags` (`executionProfile`, `callbackUrl`,
  `providerAttemptPolicy`, …), `mock`, per-request `headers` (e.g.
  `x-correlation-id`; `Authorization`/`X-API-Key` are dropped) and `timeout`.
  Without `runFlags.executionProfile` the platform defaults a run to the mock
  provider, so real callers need it.
- `runs.artifacts(runId, { grouped: false })` for the ungrouped view, where each
  entry carries `role: 'input' | 'output'`. The grouped default is unchanged; it
  includes inputs and reports `roles[]`, so a caller looking for outputs has to
  filter on one or the other.
- `Artifact.role` and `Artifact.roles` are now typed.

### Fixed

- `capabilities.run({ webhookUrl })` did nothing: the platform reads the
  completion webhook only from `runFlags.callbackUrl` and ignores a top-level
  `webhookUrl`. It is now sent as `runFlags.callbackUrl`; an explicit
  `runFlags.callbackUrl` wins.

## 3.1.0 (unreleased)

### Added

- `client.chat(params, options?)` for model-router's OpenAI-compatible
  `POST /v1/chat/completions` (needs `inferenceBaseUrl`): required `model`
  (capability alias such as `structured-extraction`), `responseFormat`
  including `json_schema`, `reasoningEffort` / `chatTemplateKwargs`, tools, and
  `execution` attribution typed on the response. `executionPolicy` / `priority`
  options are sent as `x-execution-policy` / `x-priority`.
- Types: `ChatParams`, `ChatCallOptions`, `ChatMessage`, `ChatCompletionRequest`,
  `ChatCompletionResponse`, `ChatExecution`, `ChatResolution`,
  `ChatResponseFormat`, `ExecutionPolicy`; constant `STRUCTURED_EXTRACTION_MODEL`.

### Fixed

- CI: `pnpm lint` had failed on every run because `eslint` was never a
  devDependency. Added ESLint 9 + typescript-eslint (flat config). CI and
  publish now run on the `arc-whizurai` self-hosted runners with
  `--frozen-lockfile`; publish is gated on lint/typecheck/test.

## 3.0.0 (unreleased)

### Breaking

- `EmbeddingsClient` no longer defaults to `text-embedding-3-small`. `embed()`
  (and `search()` with a text query) throws unless `request.model` or
  `config.defaultModel` is set. The model fixes the vector space, so it must be
  an explicit choice — e.g. `embedding-qwen3-0.6b-v1`.
- Axios timeouts (`ECONNABORTED`/`ETIMEDOUT`, no response) now reject with
  `TimeoutError` (code `TIMEOUT`) instead of a `WhizuraiError` with code
  `NETWORK_ERROR`.

### Added

- `client.embed()` and `client.rerank()` for model-router's `POST /v1/embeddings`
  and `POST /v1/rerank`, with `whizai` provenance, and the new
  `inferenceBaseUrl` client option they require.
- `rerank(..., { fallback: 'original-order', timeoutMs })` degradation mode.
- `assertSameEmbeddingSpace()`, `embeddingSpaceOf()`, `EmbeddingSpaceError`.
- `EmbeddingsClient` responses carry `whizai` and `embeddingSpace`; `search()`
  embeds the query with `input_type: 'query'`.
- Error messages are read from FastAPI `detail` bodies as well as
  `error`/`message`.
