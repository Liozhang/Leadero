export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  content: string;
  source: "builtin" | "custom";
  filePath?: string;  // Optional: file system path for custom templates (used in Preferences UI)
}
