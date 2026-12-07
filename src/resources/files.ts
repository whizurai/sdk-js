/**
 * Files resource — give a run its input files and download files by id.
 */

import { AxiosInstance } from 'axios';
import { StoredFile, UploadFileParams, PrivateStoragePolicy } from '../types/files';

export class FilesResource {
  constructor(private readonly http: AxiosInstance) {}

  /**
   * Upload one file, at most 50 MB (`POST /v1/files`, `write` scope). Pass the
   * returned `id` or `url` as a file or image input of a run.
   */
  async upload({ data, filename, contentType, storageAccess }: UploadFileParams): Promise<StoredFile> {
    const form = new FormData();
    const blob = data instanceof Blob ? data : new Blob([data as ArrayBuffer], { type: contentType });
    form.append('file', blob, filename);
    if (storageAccess) form.append('storageAccess', storageAccess);
    const res = await this.http.post('/v1/files', form, {
      // Not the client's JSON default: axios sets the multipart boundary.
      headers: { 'Content-Type': 'multipart/form-data' },
      maxBodyLength: Infinity,
    });
    return res.data.file as StoredFile;
  }

  /** Checks private storage before uploading private inputs or spending processing credits. */
  async privacy(): Promise<PrivateStoragePolicy> {
    const res = await this.http.get('/v1/files/privacy');
    return res.data as PrivateStoragePolicy;
  }

  /** One file's metadata (`GET /v1/files/{id}`, `read` scope). */
  async get(id: string): Promise<StoredFile> {
    const res = await this.http.get(`/v1/files/${encodeURIComponent(id)}`);
    return res.data.file as StoredFile;
  }

  /** A file's bytes (`GET /v1/files/{id}/download`, `read` scope). */
  async download(id: string): Promise<ArrayBuffer> {
    const res = await this.http.get(`/v1/files/${encodeURIComponent(id)}/download`, {
      responseType: 'arraybuffer',
    });
    return res.data as ArrayBuffer;
  }
}
