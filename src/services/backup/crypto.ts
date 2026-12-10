const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Web Crypto needs an ArrayBuffer, not a view that may share a larger buffer. */
function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** PBKDF2-HMAC-SHA256 to an AES-256-GCM key. The key cannot be exported. */
export async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', bufferOf(encoder.encode(passphrase)), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bufferOf(salt), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function aesGcmEncrypt(
  key: CryptoKey,
  iv: Uint8Array,
  aad: string,
  plaintext: string,
): Promise<Uint8Array> {
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: bufferOf(iv), additionalData: bufferOf(encoder.encode(aad)), tagLength: 128 },
    key,
    bufferOf(encoder.encode(plaintext)),
  );
  return new Uint8Array(sealed);
}

/** Throws if the key, IV, additional data or ciphertext does not match what was sealed. */
export async function aesGcmDecrypt(
  key: CryptoKey,
  iv: Uint8Array,
  aad: string,
  ciphertext: Uint8Array,
): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bufferOf(iv), additionalData: bufferOf(encoder.encode(aad)), tagLength: 128 },
    key,
    bufferOf(ciphertext),
  );
  return decoder.decode(plain);
}
