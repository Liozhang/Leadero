/**
 * VersionAndVerticalBackends — thin incremental pollers for software versions
 * and clinical trials.
 *
 *   PyPIBackend            identifier "pypi:<pkg>"      cursor = version
 *   HuggingFaceBackend     identifier "<type>:<org>/<name>" cursor = lastModified
 *   ClinicalTrialsBackend  identifier "NCTxxxxxxxx"     cursor = OverallStatus
 *
 * All three are keyless public JSON APIs; cursor is a plain string diff, so
 * each check is ONE GET. Failures return null (transient) so the scheduler's
 * failure counter surfaces persistent outages.
 *
 * @module core/tracking/registry/backends/VersionVerticalBackends
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';
import { httpJsonGet } from '../../../tool/builtin/handlers/_shared/http';

/** PyPI: report a new release when info.version changes. */
export class PyPIBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    const pkg = strategy.identifier.replace(/^pypi:/, '');
    if (!pkg) return null;
    try {
      const res = await httpJsonGet(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`, undefined, 20000);
      if (!res.ok) return null;
      const info = JSON.parse(res.body)?.info;
      const version: string | undefined = info?.version;
      if (!version) return null;
      if (!oldCursor || oldCursor === version) {
        return { changed: false, changeType: 'release', summary: '', newCursor: version };
      }
      return {
        changed: true,
        changeType: 'release',
        summary: `${entity.name}: ${oldCursor} → ${version}`,
        newCursor: version,
      };
    } catch (e) {
      Zotero.debug("[Leadero] VersionVerticalBackends: " + e);
      return null;
    }
  }
}

/** HuggingFace: cursor = repo lastModified (covers new files/weights too). */
export class HuggingFaceBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    // identifier "model:org/name" | "dataset:org/name" | "space:org/name"
    const m = /^(model|dataset|space):([^/]+)\/([^/]+)$/.exec(strategy.identifier);
    if (!m) return null;
    const [, repoType, org, name] = m;
    const path = repoType === 'model' ? 'models' : `${repoType}s`;
    try {
      const url = `https://huggingface.co/api/${path}/${encodeURIComponent(org)}/${encodeURIComponent(name)}`;
      const res = await httpJsonGet(url, undefined, 20000);
      if (!res.ok) return null;
      const repo = JSON.parse(res.body);
      const cursor = String(repo?.lastModified ?? repo?.sha ?? '');
      if (!cursor) return null;
      if (!oldCursor || oldCursor === cursor) {
        return { changed: false, changeType: 'release', summary: '', newCursor: cursor };
      }
      return {
        changed: true,
        changeType: 'release',
        summary: `${entity.name}: updated`,
        newCursor: cursor,
      };
    } catch (e) {
      Zotero.debug("[Leadero] VersionVerticalBackends: " + e);
      return null;
    }
  }
}

/** ClinicalTrials.gov v2: cursor = overall status; status changes are high-importance. */
export class ClinicalTrialsBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    const nctId = strategy.identifier;
    if (!/^NCT\d{8}$/.test(nctId)) return null;
    try {
      const url =
        `https://clinicaltrials.gov/api/v2/studies/${encodeURIComponent(nctId)}` +
        `?fields=NCTId,BriefTitle,OverallStatus,StartDate,CompletionDate`;
      const res = await httpJsonGet(url, undefined, 20000);
      if (!res.ok) return null;
      const study = JSON.parse(res.body)?.protocolSection?.statusModule;
      const status: string | undefined = study?.overallStatus;
      if (!status) return null;
      if (!oldCursor || oldCursor === status) {
        return { changed: false, changeType: 'metadata', summary: '', newCursor: status };
      }
      return {
        changed: true,
        changeType: 'metadata',
        summary: `${entity.name}: ${oldCursor} → ${status}`,
        newCursor: status,
        importance: /withdrawn|terminated|suspended/i.test(status) ? 'high' : 'medium',
      };
    } catch (e) {
      Zotero.debug("[Leadero] VersionVerticalBackends: " + e);
      return null;
    }
  }
}
