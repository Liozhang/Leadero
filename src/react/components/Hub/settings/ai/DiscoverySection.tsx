/**
 * DiscoverySection — discovery.autoExtract + search.queryRewrite + discovery.blacklist 编辑器。
 *
 * 消费时机：A 类（AutoAnalyzer.extractConceptsToMemory 和 DiscoveryEngine 每次读 pref）。
 *
 * blacklist 数据结构：
 *  - pref 存 JSON 字符串：`{ "domains": string[], "journals": string[] }`
 *  - textarea 用"一行一个"格式：split('\n')/join('\n') 互转
 *  - 原生 prefPdfParser.ts:34-63 的逻辑
 *
 * 实现策略：本地 state 维护 textarea 文本，onBlur 时解析→序列化→写 pref。
 */
import { Card } from "@/components/ui/card";
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { ToggleField } from "../shared/PrefFields";
import { SectionLoading } from "../shared/SectionLoading";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import { Textarea } from "@/components/ui/textarea";
import { prefsGetDynamic } from "../../../../utils/prefsHelpers";
import { AlertCircleIconSvg } from "../../../../utils/icons";
import { ICON } from "../../../../utils/iconSizes";
import { safeDebug } from "../../../../../utils/logger";

interface BlacklistData {
  domains: string[];
  journals: string[];
}

function parseBlacklist(raw: string): BlacklistData {
  try {
    const parsed = JSON.parse(raw || "{}");
    return {
      domains: Array.isArray(parsed.domains) ? parsed.domains : [],
      journals: Array.isArray(parsed.journals) ? parsed.journals : [],
    };
  } catch (e) {
    safeDebug("[Leadero] DiscoverySection: " + e);
    return { domains: [], journals: [] };
  }
}

function serializeBlacklist(data: BlacklistData): string {
  return JSON.stringify(data);
}

function linesToList(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function DiscoverySection(): React.ReactElement {
  const toast = useToast();
  const [domainsText, setDomainsText] = useState("");
  const [journalsText, setJournalsText] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await prefsGetDynamic("discovery.blacklist");
        if (cancelled) return;
        const parsed = parseBlacklist(String(raw ?? "{}"));
        setDomainsText(parsed.domains.join("\n"));
        setJournalsText(parsed.journals.join("\n"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const commitBlacklist = useCallback(
    async (key: "domains" | "journals", text: string) => {
      // 从两个本地字段共同序列化写入，避免 read-modify-write 竞态（修 #19）：
      // 原实现在 onBlur 时重读整个 pref 再改一个字段写回，两个 textarea 快速
      // 连续 blur 时后写者覆盖先写者的字段。本地 state 始终持有两个字段最新值。
      const data: BlacklistData = {
        domains: linesToList(key === "domains" ? text : domainsText),
        journals: linesToList(key === "journals" ? text : journalsText),
      };
      try {
        await hubRequest("settings.setGlobalParam", {
          key: "discovery.blacklist",
          value: serializeBlacklist(data),
        });
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast, domainsText, journalsText],
  );

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-discovery">
        <SettingsSectionHeader
          title={getString("hub-settings-section-discovery")}
          desc={getString("hub-settings-desc-discovery")}
        />

        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="discovery.autoExtract"
              labelKey="pref-discovery-autoExtract-label"
            />
            <ToggleField
              prefKey="search.queryRewrite"
              labelKey="pref-search-query-rewrite-label"
              defaultValue
            />
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-blacklist")}
          </div>
          <div className="hub-settings-card-body">
            {loading ? (
              <SectionLoading />
            ) : (
              <>
                <label className="hub-settings-form-field">
                  <span className="hub-settings-form-label">
                    {getString("pref-discovery-blacklist-domains-label")}
                  </span>
                  <Textarea
                    className="hub-settings-form-textarea"
                    rows={3}
                    value={domainsText}
                    placeholder={getString(
                      "pref-discovery-blacklist-domains-placeholder",
                    )}
                    spellCheck={false}
                    onChange={(e) => setDomainsText(e.target.value)}
                    onBlur={() => commitBlacklist("domains", domainsText)}
                  />
                </label>
                <label className="hub-settings-form-field">
                  <span className="hub-settings-form-label">
                    {getString("pref-discovery-blacklist-journals-label")}
                  </span>
                  <Textarea
                    className="hub-settings-form-textarea"
                    rows={3}
                    value={journalsText}
                    placeholder={getString(
                      "pref-discovery-blacklist-journals-placeholder",
                    )}
                    spellCheck={false}
                    onChange={(e) => setJournalsText(e.target.value)}
                    onBlur={() => commitBlacklist("journals", journalsText)}
                  />
                </label>
                <div className="hub-settings-hint">
                  <AlertCircleIconSvg size={ICON.sm} />
                  {getString("hub-settings-hint-one-per-line")}
                </div>
              </>
            )}
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
