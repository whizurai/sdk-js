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
  data: ArrayBuffer | Uint8Array | Blob;
  /** Name with its extension, e.g. `poster.svg`. */
  filename: string;
  /** MIME type, e.g. `image/svg+xml`. */
  contentType: string;
}
