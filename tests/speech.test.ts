/** Offline tests for client.speech (axios mocked). */
import { WhizuraiClient } from '../src/index';

jest.mock('axios');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const axios = require('axios');
const http = {
  defaults: { baseURL: 'http://localhost:3000' },
  interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
  get: jest.fn(),
  post: jest.fn(),
};
axios.create.mockReturnValue(http);
const client = () => new WhizuraiClient({ apiKey: 'test-key', baseUrl: 'http://localhost:3000' });

it('registers a recording as one multipart WAV with its name, and returns the reference', async () => {
  const reference = { artifactId: 'art_1', sha256: 'a'.repeat(64), durationMs: 4000, sampleRate: 24000, sizeBytes: 5, created: true };
  http.post.mockResolvedValue({ data: { reference } });
  await expect(client().speech.registerReference({ data: new Uint8Array([1, 2, 3, 4, 5]), name: 'FeFe, kept audition' })).resolves.toEqual(reference);
  const [path, form, options] = http.post.mock.calls[0];
  expect(path).toBe('/v1/speech/references');
  const sent = form.get('file') as File;
  expect([sent.name, sent.type, sent.size]).toEqual(['reference.wav', 'audio/wav', 5]);
  expect(form.get('name')).toBe('FeFe, kept audition');
  expect(options.headers['Content-Type']).toBe('multipart/form-data');
});
