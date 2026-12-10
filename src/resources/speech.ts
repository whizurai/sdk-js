/**
 * Speech resource — register a recording so cloned speech can name it.
 *
 * Speaking a line is the `speech:synthesize` capability
 * (`client.capabilities.execute`); this is the step before it, for the engines
 * that clone a voice from a recording.
 */

import { AxiosInstance } from 'axios';
import { RegisterSpeechReferenceParams, SpeechReference } from '../types/speech';

export class SpeechResource {
  constructor(private readonly http: AxiosInstance) {}

  /**
   * Register one recording as an Artifact owned by the API key's application
   * (`POST /v1/speech/references`, `write` scope). Send the returned
   * `artifactId` as `referenceAudioArtifactId` to `speech:synthesize`.
   *
   * The same application sending the same bytes again gets the same Artifact
   * (`created: false`). The Artifact does not expire. The platform checks
   * ownership and format only, never whether the speaker agreed to be cloned.
   */
  async registerReference({ data, name }: RegisterSpeechReferenceParams): Promise<SpeechReference> {
    const form = new FormData();
    const blob = data instanceof Blob ? data : new Blob([data as ArrayBuffer], { type: 'audio/wav' });
    form.append('file', blob, 'reference.wav');
    form.append('name', name);
    const res = await this.http.post('/v1/speech/references', form, {
      // Not the client's JSON default: axios sets the multipart boundary.
      headers: { 'Content-Type': 'multipart/form-data' },
      maxBodyLength: Infinity,
    });
    return res.data.reference as SpeechReference;
  }
}
