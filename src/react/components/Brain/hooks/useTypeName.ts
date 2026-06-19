import { useCallback } from 'react';
import { getString } from '../../../utils/locale';

/** Hook wrapper that defers getString to render phase (avoids module-top-level locale issue). */
export function useTypeName(): (type: string) => string {
  return useCallback((type: string): string => {
    const val = getString(`brain-knowledge-type-${type}` as any);
    return val.startsWith('leadero-brain-knowledge-type-') ? type : val;
  }, []);
}
