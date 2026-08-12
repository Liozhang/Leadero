/**
 * McpSection — mcp.client.* 3 字段。
 *
 * 消费时机：C 类（MCP 连接生命周期不可逆，必须重启 Zotero 才生效）。
 * UI 上加"需重启 Zotero"提示（对齐原生 prefEvents.ts:58 注释）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField, TextField } from "./PrefFields";
import { AlertCircleIconSvg } from "../../../utils/icons";

export function McpSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-mcp">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-mcp-client")}
          </h2>
        </header>
        <div className="hub-settings-restart-hint">
          <AlertCircleIconSvg size={14} />
          {getString("hub-settings-need-restart")}
        </div>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="mcp.client.enabled"
              labelKey="pref-mcp-client-enabled"
            />
            <TextField
              prefKey="mcp.client.servers"
              labelKey="pref-mcp-servers"
            />
            <TextField
              prefKey="mcp.client.relayUrl"
              labelKey="pref-mcp-relay-url"
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
