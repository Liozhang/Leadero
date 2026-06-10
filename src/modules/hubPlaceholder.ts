/**
 * TODO: Replace with real LeaderoHub implementation. Currently just shows "coming soon" dialog.
 */

export function openHubPlaceholder(): void {
  Services.prompt.alert(
    null as any,
    "LeaderoHub",
    "LeaderoHub 社区功能即将推出。\n\n将支持：提示词分享、Agent 市场、社区 Soul 模板等。",
  );
}
