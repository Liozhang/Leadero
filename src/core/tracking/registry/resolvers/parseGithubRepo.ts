/**
 * parseGithubRepo — pure URL→owner/repo parser for GitHub tracking.
 *
 * Accepts the shapes users realistically paste:
 *   https://github.com/owner/repo
 *   http://github.com/owner/repo/tree/main
 *   github.com/owner/repo/issues
 *   owner/repo
 * Rejects everything else (other hosts, missing segments, .git suffix is
 * tolerated and stripped). Zero network — trivially unit-testable.
 *
 * @module core/tracking/registry/resolvers/parseGithubRepo
 */

export interface GithubRepoRef {
  owner: string;
  repo: string;
  /** "owner/repo" — the stable strategy identifier. */
  fullName: string;
}

const GH_URL_RE = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i;
const GH_SHORT_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

/** Parse a GitHub URL or "owner/repo" shorthand. Returns null when not a repo. */
export function parseGithubRepo(input: string): GithubRepoRef | null {
  const s = (input ?? '').trim();
  if (!s) return null;

  const m = GH_URL_RE.exec(s) ?? GH_SHORT_RE.exec(s);
  if (!m) return null;

  const [, owner, repo] = m;
  // GitHub names cannot start/end with '.' or contain consecutive dots;
  // the regex already excludes most junk — this is a final sanity gate.
  if (!owner || !repo || owner.startsWith('.') || repo.startsWith('.')) return null;
  return { owner, repo, fullName: `${owner}/${repo}` };
}
