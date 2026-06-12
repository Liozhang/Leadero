/**
 * TODO: Replace with real LeaderoHub implementation. Currently just shows "coming soon" dialog.
 */

export function openHubPlaceholder(): void {
  Services.prompt.alert(
    null as any,
    "LeaderoHub",
    "LeaderoHub community features coming soon.\n\nWill support: prompt sharing, Agent marketplace, community Soul templates, and more.",
  );
}
