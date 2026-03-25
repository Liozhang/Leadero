/**
 * ZoteroMetadataSchema - Zod schemas for Zotero metadata extraction
 *
 * Provides structured schemas for extracting Zotero item metadata using AI.
 * Used with generateObject for type-safe metadata extraction.
 *
 * @module core/metadata/ZoteroMetadataSchema
 */

import { z } from 'zod';

/**
 * Creator schema (author, editor, translator, etc.)
 */
export const CreatorSchema = z.object({
  firstName: z.string().describe("First name or given name"),
  lastName: z.string().describe("Last name or family name"),
  creatorType: z.string().describe("Role: author, editor, translator, seriesEditor, bookAuthor, etc."),
});

/**
 * Zotero metadata schema for item extraction
 * Covers all common Zotero item types
 */
export const ZoteroMetadataSchema = z.object({
  // Basic identification
  title: z.string().describe("Item title"),
  itemType: z.string().optional().describe("Zotero item type: journalArticle, book, bookSection, conferencePaper, etc."),

  // Authors and contributors
  creators: z.array(CreatorSchema).optional().describe("List of creators (authors, editors, etc.)"),

  // Publication details
  abstractNote: z.string().optional().describe("Abstract or summary"),
  year: z.number().optional().describe("Publication year"),
  date: z.string().optional().describe("Full publication date"),
  publisher: z.string().optional().describe("Publisher name"),
  place: z.string().optional().describe("Place of publication"),

  // Journal/conference specific
  publicationTitle: z.string().optional().describe("Journal or conference name"),
  volume: z.string().optional().describe("Volume number"),
  issue: z.string().optional().describe("Issue number"),
  pages: z.string().optional().describe("Page range"),
  issue: z.string().optional().describe("Issue number"),
  series: z.string().optional().describe("Series title"),
  seriesTitle: z.string().optional().describe("Series title"),

  // Identifiers
  doi: z.string().optional().describe("Digital Object Identifier"),
  isbn: z.string().optional().describe("ISBN for books"),
  issn: z.string().optional().describe("ISSN for journals"),
  pmid: z.string().optional().describe("PubMed ID"),
  url: z.string().optional().describe("Web URL"),

  // Book specific
  numberOfVolumes: z.string().optional().describe("Number of volumes"),
  edition: z.string().optional().describe("Edition"),

  // Thesis specific
  thesisType: z.string().optional().describe("Type of thesis"),
  university: z.string().optional().describe("Awarding university"),

  // Conference specific
  proceedingsTitle: z.string().optional().describe("Conference proceedings title"),
  conferenceName: z.string().optional().describe("Conference name"),

  // Classification
  tags: z.array(z.string()).optional().describe("Subject tags or keywords"),
  collections: z.array(z.string()).optional().describe("Collection names"),

  // Notes
  notes: z.string().optional().describe("Additional notes or comments"),

  // Access information
  accessDate: z.string().optional().describe("Date accessed (for web resources)"),
  language: z.string().optional().describe("Language of the item"),

  // Archive info
  archive: z.string().optional().describe("Archive or repository name"),
  archiveLocation: z.string().optional().describe("Location within archive"),

  // Extra fields
  extra: z.string().optional().describe("Extra bibliographic information"),
});

/**
 * Simplified metadata schema for quick extraction
 */
export const QuickMetadataSchema = z.object({
  title: z.string().describe("Item title"),
  itemType: z.string().optional().describe("Zotero item type"),
  creators: z.array(z.object({
    firstName: z.string(),
    lastName: z.string(),
    creatorType: z.string(),
  })).optional().describe("Creators"),
  year: z.number().optional().describe("Publication year"),
  doi: z.string().optional().describe("DOI"),
  abstractNote: z.string().optional().describe("Abstract"),
  tags: z.array(z.string()).optional().describe("Keywords"),
});

/**
 * Reference parsing schema for extracting citations
 */
export const ReferenceSchema = z.object({
  title: z.string().describe("Title of the cited work"),
  authors: z.array(z.string()).optional().describe("Author names"),
  year: z.number().optional().describe("Publication year"),
  source: z.string().optional().describe("Journal or publication name"),
  volume: z.string().optional().describe("Volume"),
  issue: z.string().optional().describe("Issue"),
  pages: z.string().optional().describe("Pages"),
  doi: z.string().optional().describe("DOI if available"),
});

/**
 * Batch reference extraction schema
 */
export const BatchReferencesSchema = z.object({
  references: z.array(ReferenceSchema).describe("Array of extracted references"),
  totalCount: z.number().describe("Total number of references found"),
  confidence: z.number().describe("Overall confidence score (0-1)"),
});

/**
 * Note content analysis schema
 */
export const NoteAnalysisSchema = z.object({
  summary: z.string().describe("Brief summary of the note content"),
  keyPoints: z.array(z.string()).describe("Key points or insights from the note"),
  topics: z.array(z.string()).describe("Main topics covered"),
  sentiment: z.string().optional().describe("General sentiment (positive/neutral/critical)"),
  actionItems: z.array(z.string()).optional().describe("Any action items or follow-ups mentioned"),
  relatedItemIDs: z.array(z.number()).optional().describe("IDs of related Zotero items"),
});

/**
 * Tag suggestion schema
 */
export const TagSuggestionSchema = z.object({
  suggestedTags: z.array(z.string()).describe("Suggested tags for the item"),
  categories: z.array(z.string()).describe("Broader categories"),
  confidence: z.number().describe("Confidence score for suggestions (0-1)"),
});

/**
 * Duplicate detection schema
 */
export const DuplicateDetectionSchema = z.object({
  isDuplicate: z.boolean().describe("Whether this appears to be a duplicate"),
  confidence: z.number().describe("Confidence of duplicate detection (0-1)"),
  possibleDuplicateIDs: z.array(z.number()).optional().describe("IDs of possible duplicate items"),
  reason: z.string().describe("Explanation of why it is or isn't a duplicate"),
});

/**
 * Export types
 */
export type ZoteroMetadata = z.infer<typeof ZoteroMetadataSchema>;
export type QuickMetadata = z.infer<typeof QuickMetadataSchema>;
export type Reference = z.infer<typeof ReferenceSchema>;
export type BatchReferences = z.infer<typeof BatchReferencesSchema>;
export type NoteAnalysis = z.infer<typeof NoteAnalysisSchema>;
export type TagSuggestion = z.infer<typeof TagSuggestionSchema>;
export type DuplicateDetection = z.infer<typeof DuplicateDetectionSchema>;
