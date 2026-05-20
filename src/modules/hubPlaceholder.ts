/**
 * LeaderoHub placeholder — shows "coming soon" dialog.
 */

export function openHubPlaceholder(): void {
  Services.prompt.alert(
    null,
    "LeaderoHub",
    "LeaderoHub 社区功能即将推出。\n\n将支持：提示词分享、Agent 市场、社区 Soul 模板等。",
  );
}
