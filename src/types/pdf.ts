/**
 * Custom PDF source type definitions.
 */

export interface CustomPDFSource {
  id: string;
  name: string;
  urlTemplate: string; // "https://proxy.edu/login?url={doi}"
  enabled: boolean;
  priority: number; // 1-100, lower = higher priority
}
