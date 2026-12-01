/** One uploaded document of the client of the logged-in user, as the list shows it. */
export interface DocumentItem {
  id: string;
  /** The name the file had when it was uploaded. */
  name: string;
  sizeBytes: number;
  createdAt: string;
}

/** Resolves the HTTP status (the caller decides what it means); rejects only on network failure. */
export type PutFile = (
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress: (percent: number) => void,
) => Promise<number>;
