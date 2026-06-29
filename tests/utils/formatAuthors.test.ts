import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock locale module to avoid pulling iframe locale cache.
// formatAuthors only uses getString('search-result-et-al').
vi.mock('../../src/react/utils/locale', () => ({
  getString: (key: string) => (key === 'search-result-et-al' ? ' et al.' : key),
}));

import { formatAuthors } from '../../src/react/utils/formatAuthors';

describe('formatAuthors', () => {
  // A-C1 regression guard: ReviewCard previously called
  // `article.authors?.slice(0, 3).join(', ')` which threw TypeError
  // when authors was a string (String.prototype.slice returns a substring
  // that has no .join method). formatAuthors must accept any shape.
  describe('A-C1 regression: handles all data shapes without throwing', () => {
    it('returns empty string for null/undefined/empty', () => {
      expect(formatAuthors(null)).to.equal('');
      expect(formatAuthors(undefined)).to.equal('');
      expect(formatAuthors('')).to.equal('');
    });

    it('returns the string as-is when authors is a string', () => {
      // This is the exact case that crashed ReviewCard.tsx:119 —
      // String.prototype.slice(0,3) returned a substring, .join threw.
      expect(formatAuthors('Liao, Z.')).to.equal('Liao, Z.');
      expect(formatAuthors('Smith; Jones; Lee')).to.equal('Smith; Jones; Lee');
    });

    it('joins array of ≤3 authors with commas', () => {
      expect(formatAuthors(['Liao'])).to.equal('Liao');
      expect(formatAuthors(['Liao', 'Smith'])).to.equal('Liao, Smith');
      expect(formatAuthors(['Liao', 'Smith', 'Lee'])).to.equal('Liao, Smith, Lee');
    });

    it('returns first author + et al. for array of >3', () => {
      expect(formatAuthors(['Liao', 'Smith', 'Lee', 'Jones'])).to.equal('Liao et al.');
      expect(formatAuthors(['A', 'B', 'C', 'D', 'E', 'F'])).to.equal('A et al.');
    });

    it('coerces unknown shapes to string via String()', () => {
      expect(formatAuthors(42)).to.equal('42');
      expect(formatAuthors(true)).to.equal('true');
      // Object fallback — rare but must not throw
      expect(formatAuthors({ foo: 'bar' })).to.equal('[object Object]');
    });

    it('handles arrays containing non-string entries safely', () => {
      // Defensive: real-world data may contain numbers (e.g., year mistaken as author)
      expect(formatAuthors(['Liao', 2024, 'Lee'])).to.equal('Liao, 2024, Lee');
    });
  });

  describe('edge cases', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('does NOT call Array methods on string input (A-C1 root cause)', () => {
      // Direct assertion: passing a string must never reach `.slice().join()`
      // code path. If someone re-introduces the bug, this still passes
      // (because formatAuthors returns early), but documents the contract.
      const result = formatAuthors('Single Author');
      expect(result).to.equal('Single Author');
      expect(typeof result).to.equal('string');
    });

    it('empty array returns empty string (join of [] === "")', () => {
      expect(formatAuthors([])).to.equal('');
    });
  });
});
