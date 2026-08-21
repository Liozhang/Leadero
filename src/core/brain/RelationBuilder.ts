/**
 * RelationBuilder - Infer and manage relations between academic concepts
 *
 * @module core/brain/RelationBuilder
 */

import type {
  BrainNetworkGraph,
  ExtractedRelation,
} from '../../types/brain';
import academicBrainStore from './AcademicBrainStore';

class RelationBuilder {
  /**
   * Store extracted relations into the knowledge base
   */
  async storeExtractedRelations(
    relations: ExtractedRelation[],
  ): Promise<number> {
    let stored = 0;

    for (const rel of relations) {
      try {
        // NOTE: ExtractedRelation does not carry domain information, so we cannot
        // filter by domain here. If two domains share a concept name, LIMIT 1 may
        // return the wrong one. ORDER BY confidence DESC ensures deterministic
        // selection: the highest-confidence concept wins.
        const sourceRows = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_academic_knowledge WHERE concept = ? ORDER BY confidence DESC, id ASC LIMIT 1`,
          [rel.sourceConcept],
        );
        const targetRows = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_academic_knowledge WHERE concept = ? ORDER BY confidence DESC, id ASC LIMIT 1`,
          [rel.targetConcept],
        );

        const sourceId = sourceRows?.[0]?.id;
        const targetId = targetRows?.[0]?.id;

        if (sourceId && targetId && sourceId !== targetId) {
          await academicBrainStore.storeRelation(
            sourceId,
            targetId,
            rel.relationType,
            rel.strength,
            rel.description,
          );
          stored++;
        }
      } catch (_e) {
        // Continue on individual failure
      }
    }

    return stored;
  }

  /**
   * Use AI to infer additional relations between a set of concepts
   */
  async inferRelations(conceptIds: number[]): Promise<number> {
    if (conceptIds.length < 2) return 0;

    try {
      const { default: modelRouter } = await import('../ai/ModelRouter');
      const provider = modelRouter.resolve('agent.agent');
      if (!provider) return 0;

      // Fetch concept details
      const concepts: Array<{ id: number; concept: string; description: string }> =
        [];
      for (const id of conceptIds) {
        const knowledge = await academicBrainStore.getKnowledge(id);
        if (knowledge) {
          concepts.push({
            id: knowledge.id,
            concept: knowledge.concept,
            description: knowledge.description,
          });
        }
      }

      if (concepts.length < 2) return 0;

      const conceptList = concepts
        .map((c) => `- ${c.concept}: ${c.description}`)
        .join('\n');

      const result = await provider.execute({
        messages: [
          {
            role: 'system',
            content: `Given a list of academic concepts, identify meaningful relationships between them.
Return JSON: { "relations": [{ "source": "concept name", "target": "concept name", "type": "extends|uses|contradicts|alternative_to|prerequisite|related_to", "strength": 0.0-1.0, "description": "brief explanation" }] }
Only include relations that are well-established in the academic literature.`,
          },
          {
            role: 'user',
            content: `Identify relationships between these concepts:\n\n${conceptList}`,
          },
        ],
        temperature: 0.1,
        maxTokens: 1500,
      });

      const rawContent: any = result.content;
      const content =
        typeof rawContent === 'string'
          ? rawContent
          : Array.isArray(rawContent)
            ? rawContent.map((c: any) => c.text || '').join('')
            : '';

      // Parse and store — extract the first balanced JSON object
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return 0;

      // Find the first valid JSON object by scanning for balanced braces
      let parsed: any = null;
      const fullText = jsonMatch[0];
      let parseAttempts = 0;
      for (let end = fullText.length; end > 0; end--) {
        if (fullText[end - 1] !== '}') continue;
        try {
          parsed = JSON.parse(fullText.slice(0, end));
          break;
        } catch (e) {           Zotero.debug("[Leadero] src\core\brain\RelationBuilder: " + e);  parseAttempts++; /* shorten and retry */ }
      }
      if (!parsed) {
        Zotero.debug("[Leadero] RelationBuilder: JSON parse failed after " + parseAttempts + " truncation attempts");
        return 0;
      }
      let stored = 0;

      for (const rel of parsed.relations || []) {
        const sourceRows = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_academic_knowledge WHERE concept = ? ORDER BY confidence DESC, id ASC LIMIT 1`,
          [rel.source],
        );
        const targetRows = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_academic_knowledge WHERE concept = ? ORDER BY confidence DESC, id ASC LIMIT 1`,
          [rel.target],
        );

        const sourceId = sourceRows?.[0]?.id;
        const targetId = targetRows?.[0]?.id;

        if (sourceId && targetId && sourceId !== targetId) {
          await academicBrainStore.storeRelation(
            sourceId,
            targetId,
            rel.type || 'related_to',
            rel.strength ?? 0.5,
            rel.description,
          );
          stored++;
        }
      }

      return stored;
    } catch (_e) {
      return 0;
    }
  }

  /**
   * Get concept network graph starting from seed concepts
   */
  async expandNetwork(
    seedConcepts: string[],
    depth: number = 2,
    maxNodes: number = 30,
  ): Promise<BrainNetworkGraph> {
    // Resolve seed concept names to IDs
    const seedIds: number[] = [];
    for (const concept of seedConcepts) {
      // Try exact match first (uses index)
      let rows = await Zotero.DB.queryAsync(
        `SELECT id FROM leadero_academic_knowledge WHERE concept = ? LIMIT 1`,
        [concept],
      );
      // Fallback to prefix match (index-friendly)
      if (!rows?.[0]?.id) {
        const escaped = concept
          .replace(/\\/g, '\\\\')
          .replace(/%/g, '\\%')
          .replace(/_/g, '\\_');
        rows = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_academic_knowledge WHERE concept LIKE ? ESCAPE '\\' ORDER BY confidence DESC, id ASC LIMIT 1`,
          [`${escaped}%`],
        );
      }
      if (rows?.[0]?.id) seedIds.push(rows[0].id);
    }

    if (seedIds.length === 0) return { nodes: [], edges: [] };

    return academicBrainStore.getNetworkGraph(seedIds, depth, maxNodes);
  }
}

export default new RelationBuilder();
