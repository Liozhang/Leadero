/**
 * Methodology system types.
 *
 * A methodology is an injectable .md fragment (frontmatter + rules body) that
 * describes domain writing/reasoning rules for an agent. Methodologies are
 * bound to agents via AgentConfig.methodologyIds and injected into the system
 * prompt stable block by ContextBuilder.
 *
 * Deliberately distinct from neighboring concepts:
 * - soul (personality): methodology is "how to write/reason", soul is "who you are"
 * - prompt template: methodology is stable per-agent, prompt template is per-task
 * - workflow (skill): methodology is rules text (passively followed), workflow is
 *   tool orchestration steps (actively invoked)
 */

export interface MethodologyAxes {
  /** Forward-compat: axis-based routing. Reserved (unused in phase 1). */
  paper_type?: string[];
  section?: string[];
  language?: string[];
  journal?: string[];
}

export interface MethodologyConfig {
  /** Required. Unique id, e.g. "polishing-core". */
  id: string;
  /** Required. Human-readable name. */
  name: string;
  /** Optional. Debugging / future UI label. */
  description?: string;
  /** Forward-compat: model-driven routing signal. Reserved (unused in phase 1). */
  whenToUse?: string;
  /** Agent ids this fragment is intended for. Informational only — actual binding
   *  is controlled by AgentConfig.methodologyIds (agent declares what it pulls in). */
  appliesTo?: string[];
  /** Forward-compat: axis-based routing. Reserved (unused in phase 1). */
  axes?: MethodologyAxes;
  /** Cross-capability shared fragment (_shared/). Shared fragments sort first. */
  shared?: boolean;
  /** Merge order priority — smaller sorts earlier. Default 100. */
  priority?: number;
  /** Body: the rules text (markdown). */
  content: string;
}
