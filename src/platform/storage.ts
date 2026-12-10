/** Asks the browser to keep this origin's IndexedDB data under storage pressure. Resolves to whether it was granted. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator.storage?.persist !== 'function') return false;
  return navigator.storage.persist();
}
