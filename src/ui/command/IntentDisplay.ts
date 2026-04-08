/**
 * IntentDisplay - Visual representation of analyzed intent
 *
 * Provides a detailed breakdown of intent analysis results.
 *
 * @module ui/command/IntentDisplay
 */

import type { IntentAnalysis } from '../../core/command';
import { getString } from '../../utils/locale';

export interface DisplayOptions {
  showReasoning?: boolean;
  showEntities?: boolean;
  showSkills?: boolean;
  compact?: boolean;
}

export class IntentDisplay {
  static renderHTML(analysis: IntentAnalysis, options: DisplayOptions = {}): string {
    const {
      showReasoning = true,
      showEntities = true,
      showSkills = true,
      compact = false,
    } = options;

    const parts: string[] = [];

    parts.push(`
      <div style="padding: 10px; background: #f5f5f5; border-radius: 5px; margin-bottom: 10px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 20px;">${this.getIntentEmoji(analysis.intentType)}</span>
          <span style="font-weight: bold; font-size: 16px;">${this.formatIntentType(analysis.intentType)}</span>
          <span style="margin-left: auto; padding: 4px 12px; background: ${this.getConfidenceColor(analysis.confidence)}; color: white; border-radius: 12px; font-size: 12px;">
            ${(analysis.confidence * 100).toFixed(0)}%
          </span>
        </div>
      </div>
    `);

    if (showEntities && analysis.entities) {
      const entitiesHTML = this.renderEntities(analysis.entities);
      if (entitiesHTML) {
        parts.push(`
          <div style="margin-bottom: 10px;">
            <div style="font-weight: bold; margin-bottom: 5px; color: #666;">${getString("intent-display-details")}</div>
            ${entitiesHTML}
          </div>
        `);
      }
    }

    if (showSkills && analysis.suggestedSkills.length > 0) {
      parts.push(`
        <div style="margin-bottom: 10px;">
          <div style="font-weight: bold; margin-bottom: 5px; color: #666;">${getString("intent-display-suggested-skills")}</div>
          <div style="display: flex; flex-wrap: wrap; gap: 5px;">
            ${analysis.suggestedSkills.map(skill => `
              <span style="background: #e3f2fd; color: #1976d2; padding: 4px 10px; border-radius: 4px; font-size: 13px;">${skill}</span>
            `).join('')}
          </div>
        </div>
      `);
    }

    if (showReasoning && analysis.reasoning) {
      parts.push(`
        <div style="margin-bottom: 10px;">
          <div style="font-weight: bold; margin-bottom: 5px; color: #666;">${getString("intent-display-analysis")}</div>
          <div style="background: #fff9c4; padding: 10px; border-radius: 5px; border-left: 3px solid #fbc02d;">
            ${analysis.reasoning}
          </div>
        </div>
      `);
    }

    if (!compact && analysis.rawQuery) {
      parts.push(`
        <div style="font-size: 12px; color: #999; margin-top: 10px;">
          Query: "${analysis.rawQuery}"
        </div>
      `);
    }

    return parts.join('');
  }

  private static renderEntities(entities: Record<string, any>): string {
    const parts: string[] = [];

    if (entities.query) {
      parts.push(`<div><strong>${getString("intent-entity-search")}:</strong> "${entities.query}"</div>`);
    }

    if (entities.tags && entities.tags.length > 0) {
      parts.push(`<div><strong>${getString("intent-entity-tags")}:</strong> ${entities.tags.join(', ')}</div>`);
    }

    if (entities.outputFormat) {
      parts.push(`<div><strong>${getString("intent-entity-format")}:</strong> ${entities.outputFormat}</div>`);
    }

    if (entities.targetItems && entities.targetItems.length > 0) {
      parts.push(`<div><strong>${getString("intent-entity-items")}:</strong> ${entities.targetItems.length} ${getString("intent-entity-selected")}</div>`);
    }

    if (entities.itemCount) {
      parts.push(`<div><strong>${getString("intent-entity-limit")}:</strong> ${entities.itemCount} ${getString("intent-entity-items").toLowerCase()}</div>`);
    }

    return parts.join('');
  }

  private static formatIntentType(intentType: string): string {
    return intentType
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  private static getIntentEmoji(intentType: string): string {
    const emojis: Record<string, string> = {
      search: '🔍',
      organize: '📁',
      export: '📤',
      analyze: '📊',
      'create-note': '📝',
      'update-item': '✏️',
      'batch-tag': '🏷️',
      summarize: '📋',
      'duplicate-check': '🔎',
      cite: '📚',
      download: '⬇️',
      unknown: '❓',
    };
    return emojis[intentType] || '❓';
  }

  private static getConfidenceColor(confidence: number): string {
    if (confidence >= 0.9) return '#4caf50';
    if (confidence >= 0.7) return '#8bc34a';
    if (confidence >= 0.5) return '#ffc107';
    return '#ff9800';
  }

  static summarize(analysis: IntentAnalysis): string {
    const parts: string[] = [];

    parts.push(`${this.getIntentEmoji(analysis.intentType)} ${this.formatIntentType(analysis.intentType)}`);
    parts.push(`Confidence: ${(analysis.confidence * 100).toFixed(0)}%`);

    if (analysis.entities?.query) {
      parts.push(`Query: "${analysis.entities.query}"`);
    }

    if (analysis.suggestedSkills.length > 0) {
      parts.push(`Skills: ${analysis.suggestedSkills.join(', ')}`);
    }

    return parts.join(' | ');
  }
}

export default IntentDisplay;
