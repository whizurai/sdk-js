/** Offline tests for client.files (axios mocked). */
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

it('uploads one multipart file and returns its reference', async () => {
  const file = { id: 'f1', url: 'https://files/f1', filename: 'poster.svg', contentType: 'image/svg+xml', sizeBytes: 6 };
  http.post.mockResolvedValue({ data: { file } });
  await expect(client().files.upload({ data: new TextEncoder().encode('<svg/>'), filename: 'poster.svg', contentType: 'image/svg+xml' })).resolves.toEqual(file);
  const [path, form] = http.post.mock.calls[0];
  expect(path).toBe('/v1/files');
  const sent = form.get('file') as File;
  expect([sent.name, sent.type, sent.size]).toEqual(['poster.svg', 'image/svg+xml', 6]);
});

it('reads metadata and bytes by id', async () => {
  http.get.mockResolvedValueOnce({ data: { file: { id: 'a/b' } } }).mockResolvedValueOnce({ data: new ArrayBuffer(3) });
  await client().files.get('a/b');
  expect((await client().files.download('a/b')).byteLength).toBe(3);
  expect(http.get.mock.calls.map(([p]) => p)).toEqual(['/v1/files/a%2Fb', '/v1/files/a%2Fb/download']);
});

it('checks private readiness and explicitly marks private uploads', async () => {
  const policy = { storage: { access: 'private-signed-v1', ready: true, grantSeconds: 604800 } };
  http.get.mockResolvedValueOnce({ data: policy });
  await expect(client().files.privacy()).resolves.toEqual(policy);
  expect(http.get).toHaveBeenLastCalledWith('/v1/files/privacy');
  http.post.mockResolvedValueOnce({ data: { file: { id: 'private' } } });
  await client().files.upload({ data: new Uint8Array([1]), filename: 'pet.png', contentType: 'image/png', storageAccess: 'private' });
  expect(http.post.mock.calls[http.post.mock.calls.length - 1][1].get('storageAccess')).toBe('private');
});
