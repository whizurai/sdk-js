/** A file stored for the caller's organization (`/v1/files`). Mirrors `@whizurai/types`. */
export interface StoredFile {
  id: string;
  /** Returned by the upload. */
  url?: string;
  filename: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  /** ISO-8601; returned by `get`. */
  createdAt?: string;
}

export interface UploadFileParams {
  /** Opt-in private processing; requires an enabled application and verified storage. */
  storageAccess?: 'private';
  data: ArrayBuffer | Uint8Array | Blob;
  /** Name with its extension, e.g. `poster.svg`. */
  filename: string;
  /** MIME type, e.g. `image/svg+xml`. */
  contentType: string;
}

/** Verified private processing storage for the API key's application. A non-ready backend fails with 409/503. */
export interface PrivateStoragePolicy {
  storage: { access: 'private-signed-v1'; ready: true; grantSeconds: number };
}
