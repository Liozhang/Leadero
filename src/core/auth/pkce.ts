/**
 * PKCE (RFC 7636) helpers for authorization-code OAuth flows.
 *
 * Zotero sandbox compatibility: prefers globalThis.crypto (WebCrypto) for
 * randomness and SHA-256; falls back to a bundled pure-TS SHA-256 when
 * crypto.subtle is unavailable. The fallback is real SHA-256, not a weakened
 * hash — S256 challenges must remain spec-correct on every path.
 */

const B64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Pure-TS SHA-256 (FIPS 180-4). Used only when crypto.subtle is absent. */
export function sha256Pure(input: Uint8Array): Uint8Array {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ]);
  const l = input.length;
  const padded = new Uint8Array((((l + 8) >> 6) + 1) << 6);
  padded.set(input);
  padded[l] = 0x80;
  const dv = new DataView(padded.buffer);
  // 64-bit big-endian bit length; messages here are tiny so hi stays 0.
  dv.setUint32(padded.length - 8, Math.floor(l / 0x20000000));
  dv.setUint32(padded.length - 4, (l << 3) >>> 0);

  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 =
        ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3];
    let e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 =
        ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 =
        ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e;
      e = (d + t1) >>> 0;
      d = c; c = b; b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }

  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, h[i]);
  return out;
}

/** SHA-256 with crypto.subtle when available, pure-TS otherwise. */
export async function sha256(input: Uint8Array): Promise<Uint8Array> {
  const subtle = (globalThis as any).crypto?.subtle;
  if (subtle?.digest) {
    try {
      const buf: ArrayBuffer = await subtle.digest("SHA-256", input);
      return new Uint8Array(buf);
    } catch {
      /* fall through to pure implementation */
    }
  }
  return sha256Pure(input);
}

/** Unpadded base64url (RFC 7636 § Appendix B character set). */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : -1;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : -1;
    out += B64URL_ALPHABET[b0 >> 2];
    out += B64URL_ALPHABET[((b0 & 3) << 4) | (b1 === -1 ? 0 : b1 >> 4)];
    if (b1 === -1) break;
    out += B64URL_ALPHABET[((b1 & 15) << 2) | (b2 === -1 ? 0 : b2 >> 6)];
    if (b2 === -1) break;
    out += B64URL_ALPHABET[b2 & 63];
  }
  return out;
}

/**
 * Random bytes. crypto.getRandomValues in the chrome context; Math.random is
 * a last resort for exotic sandboxes (the verifier is single-use and
 * short-lived, but callers should not rely on that weakness being harmless).
 */
export function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const g = (globalThis as any).crypto;
  if (g?.getRandomValues) {
    g.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < n; i++) out[i] = (Math.random() * 256) | 0;
  return out;
}

export interface PkcePair {
  verifier: string;
  /** base64url(SHA256(verifier)), method S256. */
  challenge: string;
}

export async function s256Challenge(verifier: string): Promise<string> {
  const digest = await sha256(new TextEncoder().encode(verifier));
  return bytesToBase64Url(digest);
}

/** 32 random bytes → 43-char verifier per RFC 7636 §4.1. */
export async function createPkcePair(): Promise<PkcePair> {
  const verifier = bytesToBase64Url(randomBytes(32));
  return { verifier, challenge: await s256Challenge(verifier) };
}

/** Anti-CSRF state token (16 random bytes, base64url). */
export function randomState(): string {
  return bytesToBase64Url(randomBytes(16));
}
