/**
 * Unit tests for preprocessVerificationTags — verifier inline marker → chip span.
 *
 * In the vitest environment getString() has no bridge/locale cache and returns
 * the key itself, so the expected fallback is the raw tag text (e.g. "INVALID").
 */
import { describe, it, expect } from "vitest";
import { preprocessVerificationTags } from "../../../../../src/react/components/Markdown/preprocess/verificationTags";

describe("preprocessVerificationTags", () => {
  it("rewrites each known tag into a styled span (label falls back to raw tag in tests)", () => {
    const out = preprocessVerificationTags(
      "[[itemId:999]][INVALID] and (Smith, 2020)[UNREAD_SOURCE] plus [UNVERIFIED_CLAIM]",
    );
    expect(out).toContain('class="verification-tag verification-tag-invalid"');
    expect(out).toContain('class="verification-tag verification-tag-unread"');
    expect(out).toContain(
      'class="verification-tag verification-tag-unverified"',
    );
    expect(out).toContain(">INVALID</span>");
    expect(out).toContain(">UNREAD_SOURCE</span>");
    expect(out).toContain(">UNVERIFIED_CLAIM</span>");
    expect(out).not.toContain("[INVALID]");
    expect(out).not.toContain("[UNREAD_SOURCE]");
    expect(out).not.toContain("[UNVERIFIED_CLAIM]");
  });

  it("passes through unrelated bracketed text", () => {
    const src = "[1] reference and [link](http://x) and [x] plain";
    expect(preprocessVerificationTags(src)).toBe(src);
  });

  it("returns input unchanged when no bracket exists (fast path)", () => {
    expect(preprocessVerificationTags("plain text")).toBe("plain text");
    expect(preprocessVerificationTags("")).toBe("");
  });

  it("handles multiple occurrences of the same tag", () => {
    const out = preprocessVerificationTags("a [INVALID] b [INVALID] c");
    expect(out.match(/verification-tag-invalid/g)?.length).toBe(2);
  });

  it("rewrites tags even inside markdown link syntax (verifier never emits this)", () => {
    // [INVALID] as link text is rewritten too — same behaviour as verifier output
    // which always appends the tag after a citation, never as link text.
    const out = preprocessVerificationTags("[INVALID](http://x)");
    expect(out).toContain("verification-tag-invalid");
  });
});
