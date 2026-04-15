/**
 * Review Card Renderer for Literature Import
 *
 * Renders search results from search-academic-literature as a selectable
 * data table card with batch import support.
 */

import { getString } from "../../utils/locale";

interface ArticleResult {
  title?: string;
  authors?: string[];
  year?: string | number;
  source?: string;
  doi?: string;
  citedBy?: number;
  abstract?: string;
  url?: string;
}

interface ReviewCardState {
  articles: ArticleResult[];
  selectedIndices: Set<number>;
}

export function renderReviewCard(
  articles: ArticleResult[],
  onImport: (articles: ArticleResult[]) => Promise<void>,
  onSaveAsNote: (articles: ArticleResult[]) => void,
  onCancel: () => void,
  container: HTMLElement,
): { destroy: () => void } {
  const state: ReviewCardState = {
    articles,
    selectedIndices: new Set<number>(),
  };

  const card = container.ownerDocument!.createElement("div");
  card.className = "review-card";

  // Header
  const header = card.ownerDocument!.createElement("div");
  header.className = "review-card-header";
  header.textContent = `${getString("review-card-title")} (${articles.length})`;
  card.appendChild(header);

  // Select all link
  const selectAll = card.ownerDocument!.createElement("span");
  selectAll.className = "review-card-select-all";
  selectAll.setAttribute("role", "button");
  selectAll.setAttribute("tabindex", "0");
  selectAll.textContent = getString("review-card-select-all");
  selectAll.addEventListener("click", () => {
    if (state.selectedIndices.size === articles.length) {
      state.selectedIndices.clear();
    } else {
      for (let i = 0; i < articles.length; i++) state.selectedIndices.add(i);
    }
    updateSelectionUI();
  });
  header.appendChild(selectAll);

  // Scrollable list
  const list = card.ownerDocument!.createElement("div");
  list.className = "review-card-list";

  articles.forEach((article, index) => {
    const row = card.ownerDocument!.createElement("div");
    row.className = "review-card-row";
    row.dataset.index = String(index);

    const checkbox = card.ownerDocument!.createElement("div");
    checkbox.className = "review-checkbox";
    checkbox.setAttribute("role", "checkbox");
    checkbox.setAttribute("tabindex", "0");
    checkbox.setAttribute("aria-checked", "false");

    const info = card.ownerDocument!.createElement("div");
    info.className = "review-info";

    const titleEl = card.ownerDocument!.createElement("div");
    titleEl.className = "review-title";
    titleEl.textContent = article.title || "Untitled";

    const metaEl = card.ownerDocument!.createElement("div");
    metaEl.className = "review-meta";
    const metaParts = [
      article.authors?.slice(0, 3).join(", "),
      article.year,
      article.source,
    ].filter(Boolean);
    metaEl.textContent = metaParts.join(" · ");

    info.appendChild(titleEl);
    info.appendChild(metaEl);
    row.appendChild(checkbox);
    row.appendChild(info);

    const toggleSelect = () => {
      if (state.selectedIndices.has(index)) {
        state.selectedIndices.delete(index);
      } else {
        state.selectedIndices.add(index);
      }
      checkbox.setAttribute("aria-checked", String(state.selectedIndices.has(index)));
      updateSelectionUI();
    };

    checkbox.addEventListener("click", (e) => { e.stopPropagation(); toggleSelect(); });
    checkbox.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") { e.preventDefault(); toggleSelect(); } });
    row.addEventListener("click", toggleSelect);

    list.appendChild(row);
  });

  card.appendChild(list);

  // Actions
  const actions = card.ownerDocument!.createElement("div");
  actions.className = "review-card-actions";

  const buttons: Array<{ label: string; cls: string; action: () => void }> = [
    {
      label: getString("review-card-import"),
      cls: "review-btn-import",
      action: async () => {
        const selected = Array.from(state.selectedIndices).map(i => articles[i]);
        if (selected.length === 0) return;
        selectAll.textContent = `${getString("review-card-importing")} 0/${selected.length}`;
        for (let i = 0; i < selected.length; i++) {
          selectAll.textContent = `${getString("review-card-importing")} ${i + 1}/${selected.length}`;
          try {
            await onImport([selected[i]]);
          } catch { /* continue */ }
        }
        card.remove();
      },
    },
    {
      label: getString("review-card-save-note"),
      cls: "review-btn-note",
      action: () => {
        const selected = Array.from(state.selectedIndices).map(i => articles[i]);
        if (selected.length === 0) return;
        onSaveAsNote(selected);
        card.remove();
      },
    },
    {
      label: getString("review-card-cancel"),
      cls: "review-btn-cancel",
      action: () => { card.remove(); onCancel(); },
    },
  ];

  for (const btn of buttons) {
    const el = card.ownerDocument!.createElement("div");
    el.className = `review-btn ${btn.cls}`;
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.textContent = btn.label;
    el.addEventListener("click", btn.action);
    el.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") btn.action(); });
    actions.appendChild(el);
  }

  card.appendChild(actions);
  container.appendChild(card);

  function updateSelectionUI(): void {
    const rows = list.querySelectorAll(".review-card-row");
    rows.forEach((row: Element, i: number) => {
      const cb = row.querySelector(".review-checkbox") as HTMLElement;
      if (cb) {
        cb.setAttribute("aria-checked", String(state.selectedIndices.has(i)));
      }
    });
    selectAll.textContent = state.selectedIndices.size === articles.length
      ? getString("review-card-deselect-all")
      : getString("review-card-select-all");
  }

  return {
    destroy: () => { card.remove(); },
  };
}
