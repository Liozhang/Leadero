/**
 * parseVersionTargets — pure parsers for the "version" tracker type and the
 * clinical-trials type (zero network, unit-testable).
 *
 * @module core/tracking/registry/resolvers/parseVersionTargets
 */

export type VersionTarget =
  | { kind: 'pypi'; package: string; identifier: string }
  | { kind: 'huggingface'; repoType: 'model' | 'dataset' | 'space'; org: string; name: string; identifier: string };

const HF_URL_RE = /^https?:\/\/(?:www\.)?huggingface\.co\/(?:(model|models|dataset|datasets|spaces)\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?/i;
const PYPI_URL_RE = /^https?:\/\/(?:www\.)?pypi\.org\/project\/([A-Za-z0-9_.-]+)\/?/i;
const PYPI_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * Accepts: pypi.org/project/<pkg> URL, bare PyPI package name, or a
 * huggingface.co URL — with or without the model/dataset/spaces segment
 * (bare org/name = model, mirroring huggingface.co URL conventions).
 */
export function parseVersionTarget(input: string): VersionTarget | null {
  const s = (input ?? '').trim();
  if (!s) return null;

  const hf = HF_URL_RE.exec(s);
  if (hf) {
    const raw = (hf[1] ?? '').toLowerCase();
    const repoType = raw.startsWith('model') || raw === ''
      ? 'model'
      : raw.startsWith('dataset') ? 'dataset' : 'space';
    const [, , org, name] = hf;
    return { kind: 'huggingface', repoType, org, name, identifier: `${repoType}:${org}/${name}` };
  }

  const pypiUrl = PYPI_URL_RE.exec(s);
  const pkg = pypiUrl ? pypiUrl[1] : s.includes('/') || s.includes(':') ? null : s;
  if (pkg && PYPI_NAME_RE.test(pkg)) {
    return { kind: 'pypi', package: pkg, identifier: `pypi:${pkg}` };
  }
  return null;
}

/** NCT id from a bare id or a clinicaltrials.gov URL. */
export function parseNctId(input: string): string | null {
  const s = (input ?? '').trim();
  const m = /(?:^|\/)(NCT\d{8})\/?$/i.exec(s);
  return m ? m[1].toUpperCase() : null;
}
