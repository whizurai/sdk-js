/**
 * A recording registered as a speech reference (`POST /v1/speech/references`).
 * Mirrors `@whizurai/types`.
 */
export interface SpeechReference {
  /** Send as `referenceAudioArtifactId` to `speech:synthesize` (qwen3-tts, chatterbox). */
  artifactId: string;
  /** sha256 of the recording's bytes. */
  sha256: string;
  durationMs: number;
  sampleRate: number;
  sizeBytes: number;
  /** False when this application had already registered these bytes. */
  created: boolean;
}

export interface RegisterSpeechReferenceParams {
  /** A PCM s16le mono WAV of 1 to 60 seconds, at most 16 MB. */
  data: ArrayBuffer | Uint8Array | Blob;
  /** A label for the recording, 1 to 200 characters. */
  name: string;
}
