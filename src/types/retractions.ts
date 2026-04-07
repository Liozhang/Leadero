/**
 * Type definitions for RetractionAdapter
 */

/**
 * Retraction check result for a single item
 */
export interface RetractionStatus {
  isRetracted: boolean;
  reason?: string | null;  // Why it was retracted (e.g., "data falsification")
  source?: string | null;  // Source database (e.g., "Retraction Watch")
  error?: string | null;   // Error message if check failed
}

/**
 * Single retracted item in a scan result
 */
export interface RetractedItem {
  id: number;
  key: string;
  title: string;
  doi: string | null;
  pmid: string | null;
  reason: string;
  source: string;
}

/**
 * Result of scanning a library for retractions
 */
export interface RetractionScanResult {
  total: number;           // Total items scanned
  retracted: number;       // Number of retracted items found
  items: RetractedItem[];  // List of retracted items
}
