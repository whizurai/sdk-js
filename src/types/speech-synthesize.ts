/**
 * Speech Synthesis Capability Types
 *
 * Platform capability `speech:synthesize@v4` — speech on the local fleet,
 * from text or (v4) from a recorded performance. Asynchronous: `capabilities.run` returns a run; the audio is an
 * artifact. The capability is gated by `ENABLE_SPEECH_SYNTHESIS` on the
 * platform (default off), so a client may see it only once enabled.
 *
 * The shapes are flat and camelCase. The platform rejects unknown input
 * fields rather than dropping them, so a misspelt option fails loudly.
 * */

/** Capability slug, for `client.capabilities.run(...)`. */
export const SPEECH_SYNTHESIZE = 'speech:synthesize' as const;

/**
 * Engines. `qwen3-tts` (Qwen3-TTS 1.7B Base) clones a voice from a reference
 * recording plus its exact transcript; it has no preset voices.
 * `qwen3-tts-design` (Qwen3-TTS 1.7B VoiceDesign, capability v3) makes a voice
 * from a description in words and reads no recording. `chatterbox-vc`
 * (Chatterbox voice conversion, capability v4) is speech to speech: it
 * re-voices a recorded performance in the voice of a reference recording and
 * reads no text aloud.
 */
export type SpeechEngine = 'kokoro' | 'chatterbox' | 'chatterbox-vc' | 'qwen3-tts' | 'qwen3-tts-design';

/**
 * Fleet priority class. `interactive` is deliberately absent: a call over
 * this capability is never one a person is waiting on inside a request.
 * Default is the platform's `SPEECH_DEFAULT_PRIORITY` (`batch`).
 */
export type SpeechPriority = 'production' | 'batch' | 'backfill';

/** Input contract for `speech:synthesize@v4`. */
export interface SpeechSynthesizeInput {
  /**
   * UTF-8 text, NFC-normalised by the platform. Plain text only: no SSML.
   * 1-2000 characters at the contract; each engine has a tighter cap
   * (read it from the capability's `experienceMeta`). Over the cap is
   * refused with `text_too_long`, never truncated or split.
   *
   * chatterbox-vc: the words spoken in the performance. No engine reads them
   * aloud there; they are what the result's word timing is measured against,
   * and the platform does not check them against the recording.
   */
  text: string;

  /** Which engine renders the speech. */
  engine: SpeechEngine;

  /** kokoro: REQUIRED preset id, e.g. `af_heart`. Every other engine: not accepted. */
  voice?: string;

  /**
   * qwen3-tts-design: REQUIRED, and the only voice option it takes. The voice
   * in words (register, age, pace, accent, attitude), 1-600 characters,
   * NFC-normalised and trimmed by the platform. The same description with
   * another `seed` gives another speaker. To keep a designed voice, send the
   * run's audio artifact as `referenceAudioArtifactId` and its `text` as
   * `referenceText` to `qwen3-tts`. Every other engine: not accepted
   * (`invalid_option`).
   */
  voiceDescription?: string;

  /**
   * Reference voice, an artifact id owned by the calling app. chatterbox:
   * optional. qwen3-tts, chatterbox-vc: REQUIRED (for chatterbox-vc it is the
   * voice the performance is re-spoken in). kokoro, qwen3-tts-design: not
   * accepted. The platform checks ownership and format only.
   */
  referenceAudioArtifactId?: string;

  /**
   * chatterbox-vc: REQUIRED. The recorded performance to re-voice, an artifact
   * id owned by the calling app (PCM WAV, 1 to 30 seconds by default; outside
   * that fails `performance_audio_invalid`). The result keeps its timing and
   * delivery and is as long as the performance. Must not be the same artifact
   * as the reference. Every other engine: not accepted (`invalid_option`).
   */
  performanceAudioArtifactId?: string;

  /**
   * qwen3-tts: REQUIRED. The exact transcript of the reference recording,
   * 1-2000 characters, NFC-normalised by the platform. Every other engine:
   * not accepted (`invalid_option`).
   */
  referenceText?: string;

  /** kokoro only (not accepted for any other engine). 0.5 to 2. */
  speed?: number;

  /** chatterbox only (not accepted for any other engine). 0.25 to 2. */
  exaggeration?: number;

  /** chatterbox only (not accepted for any other engine). 0 to 1. */
  cfgWeight?: number;

  /** All engines. Best effort; the result reports `seedApplied`. Integer 0 to 2147483647. */
  seed?: number;

  /** Fleet class for this call. */
  priority?: SpeechPriority;
}

/** A non-fatal note on a successful synthesis. Never changes success. */
export interface SpeechWarning {
  /** e.g. `possible_truncation`, `seed_not_deterministic`, `reference_audio_trimmed`. */
  code: string;
  message: string;
}

/**
 * Output of `speech:synthesize@v4`: the artifact's metadata. The primary
 * output is the audio file itself, as an artifact (`semanticType: "audio"`).
 *
 * Everything under "what actually served" comes from the executing worker,
 * never from the request or the alias. The result carries no worker or host
 * name and no echo of the text.
 */
export interface SpeechSynthesizeResult {
  /** Storage URL. Treat as a bearer capability; do not forward credentials to it. */
  url: string;
  storageKey: string;
  contentType: 'audio/wav';
  sizeBytes: number;
  /** Lowercase hex SHA-256 of the file. */
  sha256: string;

  /** PCM s16le, mono. `sampleRate` is reported, not promised: read it. */
  durationMs: number;
  sampleRate: number;
  channels: 1;
  bitDepth: 16;

  servedEngine: SpeechEngine;
  /**
   * `af_heart`-style preset, `chatterbox-default`, `reference` (chatterbox
   * with a reference, and always for qwen3-tts and chatterbox-vc) or
   * `designed` (always for qwen3-tts-design).
   */
  servedVoice: string;
  /** The model id the runtime reported, e.g. `kokoro-82m`, `qwen3-tts-1.7b-base`. */
  servedModel: string;
  /** `null` when the worker declared none. */
  modelRevision: string | null;
  /** e.g. `tts`. */
  runtime: string;
  /** Observed by the server; free string. `null` when unknown. */
  deviceObserved: string | null;
  /** `perth` for chatterbox and chatterbox-vc output, otherwise `null` (kokoro and both qwen engines). */
  watermark: 'perth' | null;
  /** `null` when no seed was applied. */
  seedApplied: number | null;
  /** `false` when `modelRevision` or the device is unknown. */
  attributable: boolean;

  /**
   * Lowercase hex SHA-256 of the reference audio bytes the worker actually
   * conditioned on, computed by the worker. `null` when no reference was used
   * (always for qwen3-tts-design; or the worker predates this field). Never
   * `null` for qwen3-tts or chatterbox-vc: the platform refuses that commit
   * with `output_unverifiable`.
   */
  referenceAudioSha256: string | null;
  /**
   * Lowercase hex SHA-256 of the UTF-8 reference transcript the worker used
   * (after NFC). `null` when none. Never `null` for qwen3-tts.
   */
  referenceTextSha256: string | null;

  jobId: string;
  inputChars: number;
  /** Worker-measured; `null` if unreported. */
  wallMs: number | null;
  warnings: SpeechWarning[];

  /**
   * Word timing for read-along: when each word is heard and its
   * [charStart, charEnd) span in the text as sent (NFC, trimmed). Carries no
   * word text: the result never echoes the input. `null` (or absent, from an
   * older platform) when no timing was established.
   */
  words?: SpeechWordTiming[] | null;
  /** How `words` was established; `null` exactly when `words` is. */
  timing?: SpeechTimingProvenance | null;
}

/** One spoken word of the synthesized audio. */
export interface SpeechWordTiming {
  startMs: number;
  endMs: number;
  charStart: number;
  charEnd: number;
}

/** `engine`: the engine's own timestamps (kokoro). `aligned`: a forced alignment of the text to the audio. */
export interface SpeechTimingProvenance {
  source: 'engine' | 'aligned';
  /** The aligner model for `aligned`; null for engine timing. */
  model: string | null;
  /** Mean per-character alignment probability; null when not measured. */
  confidence: number | null;
}
