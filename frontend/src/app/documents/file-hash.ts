/** Lowercase hex SHA-256 of a file, computed in the browser (Web Crypto) to refuse a duplicate before uploading it. */
export async function sha256Hex(file: Blob): Promise<string> {
  // shortcut: reads the whole file into memory (fine up to the 100 MB uploads allow); hash in chunks if files grow.
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
