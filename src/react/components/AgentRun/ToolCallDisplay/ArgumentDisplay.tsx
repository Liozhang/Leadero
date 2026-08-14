/**
 * ArgumentDisplay — Structured rendering of tool call arguments.
 * Renders key-value pairs with type-appropriate formatting.
 */

import React, { useState } from "react";
import { ChevronDownIcon } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { getString } from "../../../utils/locale";
import { truncate } from "../../../../utils/truncate";
import Button from "@/components/ui/button";

interface ArgumentDisplayProps {
  args: Record<string, any>;
}

export const ArgumentDisplay: React.FC<ArgumentDisplayProps> = ({ args }) => {
  const entries = Object.entries(args);

  if (entries.length === 0) return null;

  return (
    <div className="tool-call-args">
      {entries.map(([key, value]) => (
        <ArgRow key={key} name={key} value={value} />
      ))}
    </div>
  );
};

/* ==================== ArgRow ==================== */

interface ArgRowProps {
  name: string;
  value: any;
}

const ArgRow: React.FC<ArgRowProps> = ({ name, value }) => {
  const [expanded, setExpanded] = useState(false);

  // Skip internal/meta keys
  if (name.startsWith("_") || name === "sessionId") return null;

  // Special: itemId → Item #123 style
  if (/^(itemId|item_id)$/i.test(name) && typeof value === "number") {
    return (
      <div className="tool-call-arg-row">
        <span className="tool-call-arg-key">{name}</span>
        <span className="tool-call-arg-value tool-call-arg-item">
          {getString("tool-result-item-id", { id: value })}
        </span>
      </div>
    );
  }

  // String: show quoted, truncate long
  if (typeof value === "string") {
    const display = truncate(value, 120);
    return (
      <div className="tool-call-arg-row">
        <span className="tool-call-arg-key">{name}</span>
        <span className="tool-call-arg-value">"{display}"</span>
      </div>
    );
  }

  // Number/boolean
  if (typeof value === "number" || typeof value === "boolean") {
    return (
      <div className="tool-call-arg-row">
        <span className="tool-call-arg-key">{name}</span>
        <span className="tool-call-arg-value">{String(value)}</span>
      </div>
    );
  }

  // Array: count badge + expandable list
  if (Array.isArray(value)) {
    return (
      <div className="tool-call-arg-row">
        <span className="tool-call-arg-key">{name}</span>
        <span className="tool-call-arg-value">
          <span className="tool-call-arg-badge">
            {getString("arg-badge-items", { count: value.length })}
          </span>
          {value.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              className="tool-call-arg-toggle"
              onClick={() => setExpanded(!expanded)}
              aria-label={getString("ux3-aria-toggle-argument")}
            >
              <ChevronDownIcon
                size={ICON.xs}
                className={`chevron-toggle${expanded ? " expanded" : ""}`}
              />
            </Button>
          )}
          {expanded && (
            <div className="tool-call-arg-list">
              {value.slice(0, 10).map((item, i) => (
                <div key={i} className="tool-call-arg-list-item">
                  {typeof item === "string" ? item : JSON.stringify(item)}
                </div>
              ))}
              {value.length > 10 && (
                <div className="tool-call-arg-list-more">
                  {getString("arg-badge-more", { count: value.length - 10 })}
                </div>
              )}
            </div>
          )}
        </span>
      </div>
    );
  }

  // Object: count keys + expandable
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value);
    return (
      <div className="tool-call-arg-row">
        <span className="tool-call-arg-key">{name}</span>
        <span className="tool-call-arg-value">
          <span className="tool-call-arg-badge">
            {getString("arg-badge-fields", { count: keys.length })}
          </span>
          {keys.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              className="tool-call-arg-toggle"
              onClick={() => setExpanded(!expanded)}
              aria-label={getString("ux3-aria-toggle-argument")}
            >
              <ChevronDownIcon
                size={ICON.xs}
                className={`chevron-toggle${expanded ? " expanded" : ""}`}
              />
            </Button>
          )}
          {expanded && (
            <div className="tool-call-arg-list">
              {keys.slice(0, 8).map((k) => (
                <div key={k} className="tool-call-arg-list-item">
                  <span className="tool-call-arg-key">{k}</span>:{" "}
                  {typeof value[k] === "string"
                    ? `"${value[k].slice(0, 60)}"`
                    : JSON.stringify(value[k])}
                </div>
              ))}
              {keys.length > 8 && (
                <div className="tool-call-arg-list-more">
                  {getString("arg-badge-more", { count: keys.length - 8 })}
                </div>
              )}
            </div>
          )}
        </span>
      </div>
    );
  }

  // Fallback
  return (
    <div className="tool-call-arg-row">
      <span className="tool-call-arg-key">{name}</span>
      <span className="tool-call-arg-value">{String(value)}</span>
    </div>
  );
};
