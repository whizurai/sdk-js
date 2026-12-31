# @whizurai/sdk-js

Official TypeScript/JavaScript SDK for the Whizurai Platform.

## Installation

```bash
npm install @whizurai/sdk-js
# or
pnpm add @whizurai/sdk-js
# or
yarn add @whizurai/sdk-js
```

## Quick Start

```typescript
import { WhizuraiClient } from '@whizurai/sdk-js';

const client = new WhizuraiClient({
  apiKey: 'your-api-key',
  baseUrl: 'https://api.whizur.ai' // Optional, defaults to https://api.whizur.ai
});
```

## Capabilities

Capabilities are productized AI services that you can execute directly.

### List Capabilities

```typescript
// List all published capabilities
const { capabilities, total } = await client.capabilities.list({
  status: 'published',
  category: 'video',
  limit: 20
});

console.log(`Found ${total} capabilities`);
```

### Get Capability

```typescript
// Get capability by ID or slug
const capability = await client.capabilities.get('guzzyworld:seasonal-cards/valentine');
// or
const capability = await client.capabilities.get('cap_abc123');

console.log(capability.name, capability.description);
```

### Execute Capability

```typescript
// Execute a capability (creates a run)
const { run } = await client.capabilities.run('cap_abc123', {
  imageUrl: 'https://example.com/image.jpg',
  message: 'Happy Valentine\'s Day!'
}, {
  idempotencyKey: 'unique-key-123' // Optional: ensures idempotency
});

console.log(`Run started: ${run.id}`);
console.log(`Status: ${run.status}`);
```

Further `run()` options, all optional:

| Option | Sent as | Use |
|---|---|---|
| `webhookUrl` | `runFlags.callbackUrl` | Completion webhook for this run |
| `runFlags` | body `runFlags` | `executionProfile` (`mock` / `live_smoke` / `live_full`; the platform defaults to mock without it), `callbackUrl`, `providerAttemptPolicy` |
| `executionMode` | body | `api` (default) / `manual` / `webhook` / `scheduled` |
| `mock` | body | Mock run; honoured only when the platform allows it for the app |
| `headers` | request headers | e.g. `x-correlation-id`; auth headers cannot be overridden |
| `timeout` | axios timeout | Per-request override of the client timeout (ms) |

Run artifacts come in two views. `client.runs.artifacts(runId)` is grouped: one
entry per file, inputs included, with `roles[]`. `client.runs.artifacts(runId,
{ grouped: false })` gives one entry per use with a single `role`, outputs first.
Filter on the role before treating an entry as something the run produced.

## Runs

Runs represent executions of capabilities. All capability executions create runs.

### Get Run Status

```typescript
const run = await client.runs.get('run_abc123');

console.log(`Status: ${run.status}`);
console.log(`Capability: ${run.capabilityId}`);
if (run.output) {
  console.log('Output:', run.output);
}
```

`runs.get()` reads **workflow** runs. When `capabilities.run()` hands back a
capability-run id (for example with `executionMode: 'api'`), read it with
`capabilities.getRun()` instead; `runs.get()` answers 404 for that id:

```typescript
const { run } = await client.capabilities.run('staff.coding-edit', input, { executionMode: 'api' });
const latest = await client.capabilities.getRun(run.id); // status, result, workflowRunId
```

### List Runs

```typescript
// List runs with filters
const { runs, total } = await client.runs.list({
  capabilityId: 'cap_abc123',
  status: 'succeeded',
  limit: 50
});

runs.forEach(run => {
  console.log(`${run.id}: ${run.status}`);
});
```

### Poll Until Completion

```typescript
// Poll a run until it completes
const completed = await client.runs.pollUntilDone('run_abc123', {
  interval: 2000,        // Poll every 2 seconds
  timeout: 600000,      // Timeout after 10 minutes
  onStatus: (run) => {   // Optional: callback for status updates
    console.log(`Status: ${run.status}`);
  }
});

if (completed.status === 'succeeded') {
  console.log('Run completed successfully!');
  console.log('Output:', completed.output);
} else {
  console.error('Run failed:', completed.error);
}
```

### Get Run Logs

```typescript
const logs = await client.runs.logs('run_abc123');
logs.forEach(log => console.log(log));
```

## Artifacts

Artifacts are outputs from runs (images, videos, files, etc.).

### List Artifacts

```typescript
// List artifacts for a run
const { artifacts, total } = await client.artifacts.list({
  runId: 'run_abc123',
  type: 'image',
  limit: 20
});

console.log(`Found ${total} artifacts`);
```

### Get Artifact

```typescript
const artifact = await client.artifacts.get('art_abc123');

console.log(`Type: ${artifact.type}`);
console.log(`URL: ${artifact.url}`);
console.log(`Labels:`, artifact.labels);
```

### Download Artifact

```typescript
// Download artifact content
const blob = await client.artifacts.download('art_abc123');

// In Node.js
const fs = require('fs');
const buffer = Buffer.from(await blob.arrayBuffer());
fs.writeFileSync('output.jpg', buffer);

// In browser
const url = URL.createObjectURL(blob);
const img = document.createElement('img');
img.src = url;
```

## Outcomes

An outcome is a published, versioned result (a product shot, a social post
set) run by its slug. `inputs` are keyed by the outcome's unlocked
`fieldKey`s, the ones its launch page and "Use in app" snippet list.

```typescript
const handle = await client.outcomes.run(
  'product-shot',
  { prompt: 'a red bicycle on a white background' },
  { idempotencyKey: 'order-1234' } // optional; also appId, variant, customerId
);

const run = await client.outcomes.pollUntilDone(handle.id, {
  interval: 2000,
  timeout: 600_000,
  onUpdate: (r) => console.log(r.status), // PENDING → RUNNING → SUCCEEDED
});

if (run.status === 'SUCCEEDED') {
  console.log(run.result, run.acuConsumed);
  const assets = await client.outcomes.assets(run.id); // [{ id, type, storageRef, metadata, tags, createdAt }]
} else {
  console.error(run.errorCode, run.errorMessage);
}
```

- `run()` resolves for a new run (202) and for an idempotent replay (200: same
  key, same inputs). The same key with other inputs throws a `WhizuraiError`
  with `code: 'IDEMPOTENCY_CONFLICT'` (409).
- `pollUntilDone()` stops at `SUCCEEDED`, `FAILED` or `CANCELLED`
  (`TERMINAL_OUTCOME_RUN_STATUSES`) and resolves for all three; it throws
  `TimeoutError` only when the run is still going at `timeout`.
- `INSUFFICIENT_BALANCE` (402) carries `details.purchase.url`, where ACU can be
  added. `BILLING_NOT_PROVISIONED` (409) cannot be fixed by buying ACU.
- `outcomeVersion` (`'v3'`) on `run` options and on `quote` pins an exact published version;
  omitted, the latest runs. `quote.outcomeVersion` says which version was priced.
- `client.outcomes.list({ scope, search, limit, cursor })` lists published outcomes (the
  organization's, or the marketplace's with `scope: 'marketplace'`); `client.outcomes.get(slug)`
  returns one outcome's `inputs.fields` and declared `results`; `client.outcomes.versions(slug)`
  lists its published versions and `client.outcomes.get(slug, 'v2')` reads one of them.
- Author an outcome without the dashboard: `createDraft({ name, composition })`,
  `validateDraft(id)` (what stops a publish), `updateDraft(id, { expectedRevision, composition })`
  and `publishDraft(id, expectedRevision)`, which returns the `version` to pin with
  `outcomeVersion`. `draftNextVersion(slug)` opens a draft of a published outcome's next version.
  A stale `expectedRevision` rejects with `REVISION_CONFLICT`; the key needs `outcomes.write`
  and, to publish, `outcomes.publish`.
- A finished run's `outputContract` says which declared results it has: `status: 'partial'` with
  `missing` keys means the run succeeded without them.
- Start from a description instead: `generateDraft({ description })` returns an operation, and
  `waitForOperation(operationId)` resolves when it is finished. `operation.result.draft` names the
  draft and says whether it is `publishable`; `result.problems` says what stops it. Nothing is
  published or run.
- `client.outcomes.quote(slug, { inputs, variant, appId, outcomeVersion })` says what a run with
  these inputs would hold from the balance and whether it would start now,
  without starting anything (`POST /v1/outcomes/{slug}/quote`). All fields are
  optional and inputs may be incomplete. It resolves to `{ estimatedACU, source,
  unlimited, availableACU, canStart, refusal }`; `canStart: false` still
  resolves, with `refusal: { code, message }` (e.g. `INSUFFICIENT_BALANCE`).
  One credit is one ACU.
- `client.outcomes.getRun(id)` reads one run; `client.outcomes.listRuns(slug, { limit, cursor })`
  pages an outcome's runs, newest first.

### Interactive outcome runs

An interactive outcome runs as independent item invocations a person (or a
policy) authorizes one command at a time. Start it with
`executionPolicy: 'review'` (only the first operation is authorized) or
`'automatic'`; `getRun()` then reports `interactive: true`.

```typescript
const handle = await client.outcomes.run('interactive-five-shot-story', { idea: 'a fox learns to fly' }, {
  executionPolicy: 'review',
});

const ws = await client.outcomes.workspace(handle.id); // items, slots, freshness, next actions, spend
const shot = ws.items[0];

// Generate the first shot's image from its chosen description.
const { result, workspace } = await client.outcomes.command(handle.id, {
  action: 'generate',
  operation: 'image',
  targets: [{ itemId: shot.id, sourceRevisionId: shot.description.chosen!.id }],
}); // clientActionId generated; pass { clientActionId } to make a retry replay

// Preview, then finish everything that is left within a cap.
const preview = await client.outcomes.command(handle.id, {
  action: 'finish_remaining',
  expectedControlRevision: workspace.controlRevision,
  preview: true,
});
await client.outcomes.command(handle.id, {
  action: 'finish_remaining',
  expectedControlRevision: preview.workspace.controlRevision,
});

const detail = await client.outcomes.invocation(handle.id, result.invocationIds[0]); // inputs, steps, cost
const trail = await client.outcomes.events(handle.id); // oldest first
```

- Every command names the revision it acts on. A stale one throws a
  `WhizuraiError` with `code: 'STATE_CHANGED'` (409) whose `details.workspace`
  is the current workspace; re-read and retry.
- Replaying a `clientActionId` resolves with the stored result
  (`result.replayed`); reusing it for a different command is 409
  `ACTION_KEY_REUSED`.
- Platform doc: `whizai-platform/docs/interactive-outcome-runs.md`.

#### Revise a finished result

A finished (`SUCCEEDED`) interactive run is not edited in place. `getRun()` reports
`revisable: true` when it can be revised; `createRevision()` opens a revision run that starts
from its chosen results, and the `revise` command changes it.

```typescript
const { outcomeRun, workspace: rev } = await client.outcomes.createRevision(finished.id);
// outcomeRun.revisionOfRunId === finished.id; calling it again returns the same open revision

const edits = [{
  itemId: rev.items[0].id,
  slot: 'description',
  expectedRevisionId: rev.items[0].description.chosen!.id,
  fields: { text: 'the fox at dusk, not dawn' }, // keys are the collection's item fields
}];

// Preview: nothing is written. result.preview is the RevisionPlan.
const planned = await client.outcomes.command(outcomeRun.id, {
  action: 'revise',
  edits,
  expectedControlRevision: rev.controlRevision,
  preview: true,
});
const plan = planned.result.preview as RevisionPlan; // affected, retained, work, estimateAcu

// Apply the edits and authorize exactly the plan's work, within a cap.
await client.outcomes.command(outcomeRun.id, {
  action: 'revise',
  edits,
  expectedControlRevision: planned.result.controlRevision,
  budgetAcu: plan.estimateAcu,
});
```

- `revise` takes 1 to 50 edits, at most one per slot. A run input is `itemId: ''`,
  `slot: 'input:<fieldKey>'`, `fields: { value }`.
- `plan.retained` results are reused as they are; only `plan.work` runs. A plan with `blocked`
  entries is refused (409 `PREREQUISITE_MISSING`); a `budgetAcu` under the estimate is 400
  `BUDGET_BELOW_ESTIMATE` and nothing is written.
- `createRevision()` is 409 `NOT_REVISABLE` for a run that has not succeeded and 409
  `NOT_INTERACTIVE` for a graph-walk run. Where revisions are not enabled
  (`workspace.features.revisions` is false) it and `revise` are 404 `not_available`.
- The original run lists its revisions in `getRun().revisions`, newest first.
- A workspace whose definition declares its items has `plan: null`, and one that returns named
  results instead of one assembled video has `assembly: null` and `results`. Check both for
  null before reading them.

## Automations

An automation starts an outcome, capability or workflow when a run finishes, a
step succeeds, a schedule comes round, a result is saved to Assets or a
primitive is created. An app-bound API key implies the app; any other caller
passes `{ appId }`. Unknown settings are refused, never ignored.
Platform doc: `whizai-platform/docs/automations.md`.

```typescript
// Every weekday at 09:00 Los Angeles time, run a workflow with the slot's date.
const { automation, warnings } = await client.automations.create({
  name: 'Morning digest',
  event: 'schedule.fired',
  source: { kind: 'schedule', cron: '0 9 * * 1-5', timezone: 'America/Los_Angeles', missed: 'skip' },
  action: {
    type: 'run_workflow',
    workflow: 'daily-digest',
    version: 'latest',
    inputs: { day: { from: 'schedule', field: 'date' } },
  },
});
console.log(automation.nextRunAt);

// When a dataset is created, hand its slug to a capability.
await client.automations.create({
  name: 'Index new datasets',
  event: 'primitive.created',
  source: { kind: 'primitive', type: 'dataset', status: 'active' },
  action: { type: 'run_capability', capability: 'dataset-index', version: 'latest', inputs: { slug: { from: 'primitive', field: 'slug' } } },
});

// One downstream run from one exact capability or workflow run.
const { source } = await client.automations.runSource('run_abc123');
await client.automations.oneShot({
  name: 'Caption this run',
  mode: 'use_results',
  clientRequestId: 'caption-run_abc123',
  source,
  action: { type: 'run_capability', capability: 'caption', version: 'latest', inputs: { text: { from: 'output', output: 'summary' } } },
});
```

- A `step` source (`event: 'step.succeeded'`) names `producer`, `target`, `version` and
  `step`; `targets(kind, { target })` lists each version's `steps`.
- Also: `list`, `get`, `update`, `delete`, `test`, `executions`, `retry`, `budget`, `setBudget`.

## Triggers (deprecated)

`client.triggers` is deprecated: the platform removed `/v1/triggers`
(whizai-platform #1205), so its calls answer 404. Use `client.automations`.
It will be removed in the next major version.

## Complete Example

```typescript
import { WhizuraiClient } from '@whizurai/sdk-js';

const client = new WhizuraiClient({
  apiKey: process.env.WHIZURAI_API_KEY!,
});

async function processImage() {
  // 1. List available capabilities
  const { capabilities } = await client.capabilities.list({
    status: 'published',
    category: 'image-processing'
  });

  // 2. Execute a capability
  const { run } = await client.capabilities.run(capabilities[0].id, {
    imageUrl: 'https://example.com/photo.jpg',
    style: 'vintage'
  }, {
    idempotencyKey: `process-${Date.now()}`
  });

  // 3. Poll until completion
  const completed = await client.runs.pollUntilDone(run.id);

  // 4. Get artifacts
  const { artifacts } = await client.artifacts.list({
    runId: completed.id
  });

  // 5. Download result
  if (artifacts.length > 0) {
    const blob = await client.artifacts.download(artifacts[0].id);
    console.log('Downloaded:', artifacts[0].name);
  }
}

processImage().catch(console.error);
```

> **Note:** The low-level AI verbs (`generate`, `enrich`, `search`, `moderate`,
> `recommend`) are no longer part of the public client. Use the corresponding
> published capabilities (e.g. `client.capabilities.run('text.generate', …)`)
> instead — capabilities wrap those primitives with validation, routing, and
> artifact tracking.

## Image generation with a reference image

`image:generate@v4` takes an optional reference image. Where your app's images
run on the local fleet, the render starts from it (img2img): about 0.3 borrows
its palette, light and mood for a new picture; about 0.6 keeps its composition.
Anywhere else the platform refuses it rather than ignore it. Send one source.

```typescript
import { IMAGE_GENERATE, type ImageGenerateInput } from '@whizurai/sdk-js';

const input: ImageGenerateInput = {
  prompt: 'a cozy bar on trivia night, warm light, no people, no text',
  size: '1024x1024',
  referenceImageBase64: bytes.toString('base64'),
  referenceImageContentType: 'image/jpeg',
  referenceStrength: 0.3,
};
const { run } = await client.capabilities.run(IMAGE_GENERATE, { ...input }, { idempotencyKey });
```

The image artifact's `metadata.reference` (`{ sha256, strength }`) is what the
render actually started from; compare the hash with your bytes. A run whose
runtime did not confirm the reference fails `imagegen/reference_not_applied`.

## Speech synthesis

`speech:synthesize` is a capability, so it runs through `capabilities.run`; the
audio comes back as an artifact. Input and result are typed
(`SpeechSynthesizeInput`, `SpeechSynthesizeResult`).

| Engine | Voice | Engine-only options | Watermark |
|---|---|---|---|
| `kokoro` | `voice` preset (required) | `speed` | `null` |
| `chatterbox` | default, or `referenceAudioArtifactId` | `exaggeration`, `cfgWeight` | `perth` |
| `qwen3-tts` | `referenceAudioArtifactId` **and** `referenceText` (both required) | none | `null` |
| `qwen3-tts-design` | `voiceDescription` (required): a voice made from words, no recording | none | `null` |
| `chatterbox-vc` | `performanceAudioArtifactId` **and** `referenceAudioArtifactId` (both required): a recorded performance re-spoken in the reference's voice | none | `perth` |

`seed` and `priority` are accepted for every engine. The platform refuses an
option an engine does not take (400 `invalid_option`); the SDK does not
pre-validate.

```typescript
import { SPEECH_SYNTHESIZE, type SpeechSynthesizeInput } from '@whizurai/sdk-js';

const input: SpeechSynthesizeInput = {
  text: 'Chapter one.',
  engine: 'qwen3-tts',
  referenceAudioArtifactId: refArtifactId,
  referenceText: 'The exact words spoken in the reference recording.',
  priority: 'production',
};
const { run } = await client.capabilities.run(SPEECH_SYNTHESIZE, { ...input });
```

The result's `referenceAudioSha256` / `referenceTextSha256` are what the worker
actually conditioned on (`null` when no reference was used; never `null` for
`qwen3-tts`). Compare them with what you sent before trusting the voice.

`qwen3-tts-design` makes a new voice from a description; another `seed` gives
another speaker. To keep one, clone it: pass the designed run's audio artifact
as `referenceAudioArtifactId` and its text as `referenceText` to `qwen3-tts`.

```typescript
const audition: SpeechSynthesizeInput = {
  text: 'Good morning. I would like to go to the park.',
  engine: 'qwen3-tts-design',
  voiceDescription: 'A deep, slow, gravelly older man, deadpan and unhurried.',
  seed: 7,
};
```

`chatterbox-vc` is speech to speech. It takes a recording of the line being
performed and returns the same performance in another voice: timing and
delivery stay, the voice changes, and the result is as long as the
performance. `text` is the words spoken in the recording; nothing reads it
aloud, it is what the result's word timing is measured against.

```typescript
const revoiced: SpeechSynthesizeInput = {
  text: 'Not the vacuum again.', // the words of the performance
  engine: 'chatterbox-vc',
  performanceAudioArtifactId: take.artifactId, // PCM WAV, 1 to 30 seconds
  referenceAudioArtifactId: voice.artifactId, // the voice to say it in
};
```

Register either recording with `client.speech.registerReference` (below).

### Registering a reference recording

`referenceAudioArtifactId` must name an Artifact of your application. The audio
of an earlier speech run is one; for any other recording, register it:

```typescript
const reference = await client.speech.registerReference({
  data: wavBytes, // PCM s16le mono WAV, 1 to 60 seconds, at most 16 MB
  name: 'FeFe, kept audition',
});
// reference.artifactId -> referenceAudioArtifactId
```

The same application sending the same bytes again gets the same Artifact
(`created: false`). A registered reference does not expire, unlike a run's
audio output (90 days), so register a designed audition you mean to keep.
The platform checks ownership and format only, never whether the speaker
agreed to be cloned.

`words` and `timing` give word timing for read-along: each word's `startMs` /
`endMs` in the audio and its `[charStart, charEnd)` span in the text as sent.
They carry no word text. `timing.source` is `engine` (the engine's own
timestamps) or `aligned` (forced alignment, with the aligner `model` and a
`confidence`). Both are `null`, or absent on an older platform, when no timing
was established, so render plain text in that case.

## Video route table

Which video models a requirements-routed shot can land on, per route tier
(`GET /v1/model-router/video-routes`). Apps that price video check their price
list against it, so a routing change cannot land on an unpriced model.

```ts
const table = await client.getVideoRoutes();
if (table.version !== 1) throw new Error('unknown route table version');
table.tiers.directed.defaultModel; // 'bytedance/seedance-2-5'
table.models.filter((m) => m.reach === 'explicit'); // reachable only when named
```

## Model catalogue

Every model a caller may pass as `model` to a catalogue-backed capability
(`image:generate`, `image:edit`), per operation, with the operation's default
and a dated provider price (`GET /v1/model-router/catalog`). Retired models
are absent, and naming one is refused with `model_not_available`.

```ts
const catalog = await client.getModelCatalog('image_edit');
const [edit] = catalog.operations;
edit.default; // the model used when a run names none
edit.models.filter((m) => m.reach === 'explicit'); // run only when named
await client.capabilities.run('image:edit', { /* ... */ model: edit.models[0].id });
```

## Provider catalogue

Every kie.ai and Wivy model WhizAI synced from the providers' own model lists,
with its use cases, status, input fields per mode and published prices
(`GET /v1/model-router/provider-catalog`, permission `catalog.read`). Filter by
`useCase` (`talking-picture`, `image-to-video`, `text-to-video`,
`text-to-image`, `image-edit`), `host` (`kieai`, `wivy`) and `status`. Without
`status`, only runnable models are listed: `candidate` runs only when named,
`validated` may be routed to. List models and prices from here rather than
keeping a table in the app.

```ts
const catalog = await client.getProviderCatalog({ useCase: 'talking-picture' });
for (const m of catalog.models) {
  m.id; // 'kieai/bytedance/omnihuman-1-5', accepted as `model`
  m.modes.flatMap((mode) => mode.prices); // [{ usd: 0.14, unit: 'second', label: '720p' }]
}
```

An unknown `useCase` is refused with 400; 503 `CATALOG_UNAVAILABLE` means the
platform could not read the catalogue.

## Text generation and image description (gateway)

`generateText()` and `describeImage()` call the api-gateway at `baseUrl` (no
`inferenceBaseUrl` needed). The gateway takes your app from the API key and
runs the request on the WhizAI fleet under your app's policy, so declare a
scheduling class on every call: `interactive` only where a person is waiting
(and your policy grants it), `production` for live product work, `batch` for
pipelines.

```typescript
const text = await client.generateText({
  prompt: 'Suggest a caption for a corgi in a raincoat',
  model: 'chat',
  reasoningEffort: 'none',
  maxTokens: 200,
  metadata: { priority: 'interactive', timeoutMs: 60_000 },
});
console.log(text.choices[0].text, text.model, text.execution);

const scene = await client.describeImage(
  {
    image: base64Bytes, // or imageUrl, never both
    prompt: 'Describe the subject and setting as JSON.',
    model: 'qwen3-vl:30b-a3b-instruct', // omitted: the `vision` alias
    metadata: { priority: 'interactive', timeoutMs: 315_000 },
  },
  { timeoutMs: 330_000 } // HTTP timeout; keep it above metadata.timeoutMs
);
console.log(scene.description, scene.model);
```

- When you parse the answer, send `responseFormat: { type: 'json_object' }` as well as asking for JSON in
  the prompt. Leave it off for a plain yes/no or a sentence.
- Read the served model from the response's `model`, never from your request.
- `metadata` carries scheduling only; the gateway drops any identity fields.
- Use `describeImage()` when you need a synchronous answer about the exact bytes
  you hold; use the `image:describe` capability for tracked, async runs.

## Embeddings, Rerank, Chat and Transcription

Direct inference against `POST /v1/embeddings`, `POST /v1/rerank`,
`POST /v1/chat/completions` (see [Chat completions](#chat-completions)) and
`POST /v1/audio/transcriptions` (see [Transcription](#transcription)).
Responses keep their wire shape (snake_case), including the optional `whizai`
provenance block.

These endpoints are served by **model-router**, not the api-gateway at
`baseUrl`, so set `inferenceBaseUrl`. The same `apiKey` authenticates there
(sent as `X-API-Key` and `Authorization: Bearer`; model-router verifies it with
the gateway). Without `inferenceBaseUrl`, `embed()`/`rerank()`/`chat()`/`transcribe()` throw
`WhizuraiError` with code `INFERENCE_BASE_URL_REQUIRED`.

```typescript
const client = new WhizuraiClient({
  apiKey: process.env.WHIZURAI_API_KEY!,
  inferenceBaseUrl: 'https://model-router.staging.whizur.ai',
});
```

### Embed

`model` is **required** — there is no default, because the model fixes the
vector space. Use a pinned alias such as `embedding-qwen3-0.6b-v1`.

**Set `inputType` correctly.** Retrieval queries must pass `inputType: 'query'`;
passages being indexed use `'document'` (the default). Qwen3-Embedding applies
its retrieval instruction only to query inputs — a query embedded as a document
gets no instruction and retrieves worse, with no error.

```typescript
const res = await client.embed({
  model: 'embedding-qwen3-0.6b-v1',
  input: ['late night tacos', 'jazz brunch'], // string or up to 128 strings
  inputType: 'document',                    // or 'query' (default 'document')
  instruction: 'Represent the listing for retrieval', // optional
});

res.data[0].embedding;          // number[]
res.whizai?.embedding_space;    // 'qwen3-embedding-0.6b:<rev>:1024:normalized:qwen3-embed-instruct-v1'
res.whizai?.model_revision;     // string | null
res.whizai?.worker;             // { id, name } when attributable
```

**Never compare vectors across `embedding_space` values.** Store the space next
to every vector, and check it before computing similarity:

```typescript
import { assertSameEmbeddingSpace } from '@whizurai/sdk-js';

// Throws EmbeddingSpaceError if the spaces differ, or if either is missing
// or contains 'unknown'. Accepts strings, provenance blocks or responses.
assertSameEmbeddingSpace(storedSpace, queryRes);
```

Older non-fleet models (e.g. `nomic-embed-text`) return no `embedding_space`;
the guard treats that as non-comparable, not as a wildcard.

### Rerank

```typescript
const ranked = await client.rerank({
  model: 'rerank-qwen3-0.6b-v1',
  query: 'live music tonight',
  documents: ['doc a', 'doc b', 'doc c'], // 1..64
  topN: 2,
});
ranked.results; // [{ index, relevance_score }] sorted by score, descending
```

Without options, `rerank()` throws on any failure (the platform fails fast
with 503/504 when no worker is available or the call times out).

### Rerank fallback mode

A reranker should never be a correctness dependency. With
`fallback: 'original-order'`, a timeout, network error, 408, 429 or 5xx resolves
instead of throwing:

```typescript
const out = await client.rerank(
  { model: 'rerank-qwen3-0.6b-v1', query, documents },
  { fallback: 'original-order', timeoutMs: 1500 }
);

if (out.degraded) {
  // out.results: [{ index: 0, relevance_score: null }, { index: 1, ... }, ...]
  // (original order, truncated to topN when given)
  log.warn('rerank degraded', out.reason, out.error); // reason: 'timeout' | 'network_error' | 'http_503' | ...
}
```

Validation and auth errors (400, 401, 403, 404, 422) **always throw**, even in
fallback mode — they are caller bugs, not outages. A 401/403/404 message ends
with `(check inferenceBaseUrl: …)`, since pointing the client at the wrong host
(e.g. the gateway) produces exactly those. A missing `inferenceBaseUrl` also
throws in fallback mode.

Error messages are taken from any body shape the platform returns:
`{error: {code, message}}`, `{error, message}`, or FastAPI's `{detail: …}`
(string, `{error, message}` object, or validation list).

### Chat completions

`client.chat(params, options?)` calls model-router's OpenAI-compatible
`POST /v1/chat/completions`. `model` is **required**: name a capability alias
(`structured-extraction`, `chat`, `coding`, …), not a concrete model id, so the
router can resolve it to whatever currently serves that capability.

```typescript
import { STRUCTURED_EXTRACTION_MODEL } from '@whizurai/sdk-js';

const res = await client.chat(
  {
    model: STRUCTURED_EXTRACTION_MODEL, // 'structured-extraction'
    messages: [
      { role: 'system', content: 'Extract events as JSON.' },
      { role: 'user', content: postText },
    ],
    maxTokens: 2048,
    temperature: 0,
    reasoningEffort: 'none', // or chatTemplateKwargs: { enable_thinking: false }
    responseFormat: {
      type: 'json_schema',
      json_schema: { name: 'events', schema: eventsSchema, strict: true },
    },
  },
  { executionPolicy: 'fleet-required', timeoutMs: 120_000 }
);

res.choices[0].message.content; // the JSON string
res.model;                      // concrete model that answered, e.g. 'GLM-5.3-Flash-EXL3'
res.execution?.resolution;      // alias -> family -> model -> worker; absent = unattributed
```

- camelCase params map to the wire (`maxTokens` → `max_tokens`,
  `responseFormat` → `response_format`, `reasoningEffort`, `chatTemplateKwargs`,
  `topP`, `stop`, `tools`/`toolChoice`, `provider`, `metadata`, …); unset fields
  are not sent, so server defaults apply.
- `options.executionPolicy` is sent as `x-execution-policy`, `options.priority`
  as `x-priority`. Under `fleet-required`, a capability nothing serves rejects
  with a 503 whose `code` is `no_capable_model` — do not fall back to another
  provider yourself.
- The response has no `whizai` block (unlike embed/rerank): attribution is
  `execution` (`execution`, `runtime`, `fleet_job_id`, `resolution`).
- Non-streaming only; `stream: true` is not supported by `chat()`.

### Audio events (laughter)

```ts
const { events, duration } = await client.detectAudioEvents(
  { file: base64Audio },
  { timeoutMs: 15 * 60_000 }
);
// events: [{ kind: 'laughter', start: 12.48, end: 14.72, confidence: 0.93 }, ...]  (seconds)
```

For recordings with an audience. An empty `events` means none was heard; an outage rejects. Needs
`inferenceBaseUrl`. What was measured: whizai-platform `docs/audio-events.md`.

### Transcription

`client.transcribe(params, options?)` calls model-router's
`POST /v1/audio/transcriptions`. Give exactly one of `fileUrl`, `file` (base64)
or `artifactId`; otherwise it throws `ValidationError` (`AUDIO_SOURCE_REQUIRED`).

```typescript
const res = await client.transcribe(
  { fileUrl, language: 'en', responseFormat: 'json', model: 'whisper-large-v3-turbo' },
  { priority: 'production', timeoutMs: 120_000 }
);

res.text;     // full transcript
res.model;    // model that served it
res.provider; // provider that served it, e.g. 'vllm'
```

- camelCase maps to the wire (`fileUrl` → `file_url`, `artifactId` →
  `artifact_id`, `responseFormat` → `response_format`,
  `timestampGranularities` → `timestamp_granularities`); unset fields are not
  sent. The server's default `responseFormat` is `verbose_json` (with `segments`).
- `options` sends `x-execution-policy`, `x-priority` and, with `timeoutMs`,
  `x-request-timeout-ms`, so the router drops the job when you stop waiting.
- With `metadata.idempotencyKey`, a transcription still running after the
  router's wait answers `202`; `transcribe()` rejects with code
  `TRANSCRIPTION_PENDING` and `details: { jobId, state }`. Re-send the same
  request to re-attach.
- Attribution is `provider` and `model` only; there is no `execution` block.

### Legacy `EmbeddingsClient`

The standalone `EmbeddingsClient` (`src/ai`) no longer defaults to
`text-embedding-3-small`. Pass `model` per request or set `defaultModel`
explicitly; otherwise `embed()` throws. Its response now carries `whizai` and
`embeddingSpace` when the server returns them. `search()` embeds a text query
with `input_type: 'query'`; pass `inputType` on `embed()` yourself otherwise.
This is the breaking change behind 3.0.0 — see [CHANGELOG.md](./CHANGELOG.md).

## Error Handling

The SDK throws typed errors for different scenarios. All extend `WhizuraiError`,
which carries `status` and `code`:

```typescript
import {
  WhizuraiError,
  NotFoundError,
  AuthenticationError,
  ValidationError,
  RateLimitError,
} from '@whizurai/sdk-js';

try {
  await client.capabilities.run('invalid-id', {});
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error('Capability not found');
  } else if (error instanceof AuthenticationError) {
    console.error('Check your API key');
  } else if (error instanceof WhizuraiError) {
    console.error(`Platform error ${error.status} (${error.code}):`, error.message);
  } else {
    console.error('Unexpected error:', error);
  }
}
```

## Idempotency

All methods that create resources support idempotency:

```typescript
// Execute with idempotency key
const { run } = await client.capabilities.run('cap_123', input, {
  idempotencyKey: 'unique-key-123'
});

// Calling again with the same key returns the same run
const { run: sameRun } = await client.capabilities.run('cap_123', input, {
  idempotencyKey: 'unique-key-123'
});

console.log(run.id === sameRun.id); // true
```

## TypeScript Support

The SDK is written in TypeScript and provides full type definitions:

```typescript
import type {
  Capability,
  Run,
  Artifact,
  Trigger,
  ListCapabilitiesOptions,
  ExecuteCapabilityOptions
} from '@whizurai/sdk-js';

const options: ListCapabilitiesOptions = {
  status: 'published',
  limit: 10
};

const { capabilities } = await client.capabilities.list(options);
const capability: Capability = capabilities[0];
```

## Authentication

The SDK uses API key authentication. Get your API key from the [Whizurai Dashboard](https://whizur.ai).

```typescript
const client = new WhizuraiClient({
  apiKey: process.env.WHIZURAI_API_KEY!,
  baseUrl: 'https://api.whizur.ai' // Optional
});
```

## What's NOT Available

The default `WhizuraiClient` does **NOT** expose:
- ❌ `client.workflows.run()` - Use `client.capabilities.run()` instead
- ❌ `client.workflows.create()` - Admin operation
- ❌ `client.capabilities.create()` - Admin operation

For admin operations, use `WhizuraiAdminClient` (separate import).

## Documentation

- [Full API Documentation](https://docs.whizurai.com)
- [SDK Contract](./docs/SDK_CONTRACT.md)
- [SDK Surface Design](./docs/SDK_SURFACE_DESIGN.md)
- [Examples](https://github.com/whizurai/examples)

## License

MIT

### Private processing storage

Applications enabled for private processing can verify storage before sending inputs or spending processing credits. `GET /v1/files/privacy` requires the application's API key and read permission; it returns `storage.access = private-signed-v1`, `ready = true`, and `grantSeconds`. Unavailable or unconfigured storage fails with 409/503. Uploads opt in with `storageAccess: private`; capability runs use `runFlags.storageAccess: private`, and synchronous image requests use `metadata.storageAccess: private`. Private URLs are bounded grants: keep identifiers and fetch through authenticated file access rather than publishing grants. Other runs retain their existing storage policy.

```ts
await client.files.privacy();
await client.files.upload({ data, filename: "pet.png", contentType: "image/png", storageAccess: "private" });
```
