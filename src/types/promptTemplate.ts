export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  content: string;
  source: "builtin" | "custom";
}
