/**
 * Unit tests for PKCE helpers — RFC 7636 vectors, base64url, pure SHA-256.
 */
import { describe, it, expect } from "vitest";

import {
  bytesToBase64Url,
  createPkcePair,
  randomBytes,
  randomState,
  s256Challenge,
  sha256,
  sha256Pure,
} from "../../../src/core/auth/pkce";

const enc = (s: string) => new TextEncoder().encode(s);

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

describe("bytesToBase64Url", () => {
  it("encodes without padding and URL-safe alphabet", () => {
    expect(bytesToBase64Url(enc("abc"))).toBe("YWJj");
    expect(bytesToBase64Url(enc("a"))).toBe("YQ");
    expect(bytesToBase64Url(enc("ab"))).toBe("YWI");
    expect(bytesToBase64Url(new Uint8Array(0))).toBe("");
  });
});

describe("sha256Pure", () => {
  it("matches FIPS 180-4 test vectors", () => {
    expect(bytesToHex(sha256Pure(enc("")))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(bytesToHex(sha256Pure(enc("abc")))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("handles inputs across block boundaries", () => {
    // 55 bytes: exactly one block with padding; 56 bytes: spills into two.
    const a = new Uint8Array(55).fill(0x61);
    const b = new Uint8Array(56).fill(0x61);
    expect(sha256Pure(a).length).toBe(32);
    expect(sha256Pure(b).length).toBe(32);
    expect(bytesToHex(sha256Pure(a))).not.toBe(bytesToHex(sha256Pure(b)));
  });
});

describe("sha256 (subtle-first wrapper)", () => {
  it("agrees with the pure implementation", async () => {
    const viaWrapper = await sha256(enc("abc"));
    expect(bytesToHex(viaWrapper)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("s256Challenge", () => {
  it("matches the RFC 7636 Appendix B vector", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    await expect(s256Challenge(verifier)).resolves.toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("pure implementation alone also matches the RFC vector", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const digest = sha256Pure(enc(verifier));
    expect(bytesToBase64Url(digest)).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
});

describe("createPkcePair", () => {
  it("produces a 43-char verifier and a consistent S256 challenge", async () => {
    const { verifier, challenge } = await createPkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9-_]{43}$/);
    await expect(s256Challenge(verifier)).resolves.toBe(challenge);
  });

  it("produces different pairs on each call", async () => {
    const a = await createPkcePair();
    const b = await createPkcePair();
    expect(a.verifier).not.toBe(b.verifier);
  });
});

describe("randomBytes / randomState", () => {
  it("returns the requested length within byte range", () => {
    const bytes = randomBytes(32);
    expect(bytes.length).toBe(32);
    expect(Array.from(bytes).every((b) => b >= 0 && b <= 255)).toBe(true);
  });

  it("state tokens differ between calls", () => {
    expect(randomState()).not.toBe(randomState());
  });
});
