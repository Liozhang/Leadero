import { useCallback } from "react";
import { getString } from "../../../utils/locale";

/** Hook wrapper that defers getString to render phase (avoids module-top-level locale issue). */
export function useTypeName(): (type: string) => string {
  return useCallback((type: string): string => {
    const key = `brain-knowledge-type-${type}`;
    const val = getString(key as any);
    // getString 缺失形态因环境而异：iframe 返回无前缀 key，XUL 返回带 'leadero-' 前缀。
    // 两种都视为未本地化 → 回退到原始 type 字符串。
    const isUnresolved =
      val === key ||
      val === `leadero-${key}` ||
      val.startsWith("leadero-brain-knowledge-type-");
    return isUnresolved ? type : val;
  }, []);
}
