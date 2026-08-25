/**
 * TokenExplorer — 设计令牌可视化开发面板（palette-only func "tokens"）。
 *
 * 数据源：leadero-tokens.css 以 raw string import（webpack asset/source，
 * 与 index.tsx 样式注入同通道）。解析出亮/暗两套声明值，再用
 * getComputedStyle 在容器上读取【解析终值】（含 var() 链与当前明暗），
 * 展示：色板 / 间距标尺 / 圆角样例 / 字号样例 / 其余表格。
 *
 * 明暗跟随系统（prefers-color-scheme）——切换系统主题后重进面板即可
 * 看到另一套值。点击令牌名复制变量名。
 *
 * @module react/components/Dev/TokenExplorer
 */

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import tokensCss from "../../../../addon/content/chat/react/leadero-tokens.css";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";

/* ── 解析 ── */

type TokenMap = Map<string, string>; // name -> declared value

function parseDefs(css: string): TokenMap {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const map: TokenMap = new Map();
  const re = /(--[a-zA-Z][a-zA-Z0-9-]*)\s*:\s*([^;{\n]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(noComments)) !== null) {
    map.set(m[1], m[2].trim());
  }
  return map;
}

function splitLightDark(css: string): { light: string; dark: string } {
  const marker = css.indexOf("@media (prefers-color-scheme: dark)");
  if (marker === -1) return { light: css, dark: "" };
  return { light: css.slice(0, marker), dark: css.slice(marker) };
}

/* ── 分组 ── */

const GROUP_ORDER: [string, RegExp][] = [
  ["spacing", /^--space-/],
  ["radius", /^--radius-/],
  ["text", /^--text-|--leading-|--tracking-|--font-/],
  ["shadow", /^--shadow-/],
  ["z", /^--z-/],
  [
    "color",
    /^--data-|^--signal-|^--brand-|^--border-|^--surface-|^--page-|^--overlay-mix|^--chart-|--hub-bg|--hub-border|--leadero-brand|--type-|--graph-node|--discovery-|--badge-|--text-on-|--card-|--popover-|--sidebar-|--success|--warning|--info|^--background$|^--foreground$|^--primary|^--secondary|^--muted|^--destructive|^--border$|^--input$|^--ring$/,
  ],
];

function groupOf(name: string): string {
  for (const [key, re] of GROUP_ORDER) if (re.test(name)) return key;
  return "misc";
}

const pxOf = (v: string): number | null => {
  const m = v.match(/^(-?[\d.]+)px$/);
  return m ? parseFloat(m[1]) : null;
};

/* ── 面板 ── */

export function TokenExplorer(): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const [resolved, setResolved] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");
  const [dark, setDark] = useState(false);

  const { light, dark: darkCss } = useMemo(() => splitLightDark(tokensCss), []);
  const lightMap = useMemo(() => parseDefs(light), [light]);
  const darkMap = useMemo(() => parseDefs(darkCss), [darkCss]);

  // 解析终值：一次遍历 getComputedStyle（含 var 链 + 当前明暗）
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setDark(window.matchMedia("(prefers-color-scheme: dark)").matches);
    const cs = window.getComputedStyle(el);
    const out: Record<string, string> = {};
    for (const name of lightMap.keys()) {
      const v = cs.getPropertyValue(name.slice(2)).trim();
      if (v) out[name] = v;
    }
    for (const name of darkMap.keys()) {
      const v = cs.getPropertyValue(name.slice(2)).trim();
      if (v) out[name] = v;
    }
    setResolved(out);
  }, [lightMap, darkMap]);

  const copy = (name: string) => {
    void navigator.clipboard?.writeText(`var(${name})`).then(() => {
      setCopied(name);
      window.setTimeout(() => setCopied(""), 1200);
    });
  };

  const byGroup = useMemo(() => {
    const g: Record<string, string[]> = {
      spacing: [],
      radius: [],
      text: [],
      shadow: [],
      z: [],
      color: [],
      misc: [],
    };
    // 亮色全量 + 仅暗色存在的键
    for (const name of new Set([...lightMap.keys(), ...darkMap.keys()])) {
      g[groupOf(name)].push(name);
    }
    for (const k of Object.keys(g)) g[k].sort();
    return g;
  }, [lightMap, darkMap]);

  const Row = ({ name }: { name: string }): React.ReactElement => {
    const decl = darkMap.get(name) ?? lightMap.get(name) ?? "";
    const res = resolved[name] ?? "";
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => copy(name)}
        title={`${decl}${res && res !== decl ? ` → ${res}` : ""}`}
        className="h-auto py-0 px-[var(--space-1)] items-baseline gap-[var(--space-2)] text-left"
      >
        <code className="text-[length:var(--text-xs)] text-[color:var(--data-blue-dark)]">
          {copied === name ? "✓" : name}
        </code>
        <span className="text-[length:var(--text-2xs)] text-[color:var(--text-tertiary)] truncate font-normal">
          {decl}
        </span>
        {darkMap.has(name) && (
          <span className="text-[length:var(--text-2xs)] text-[color:var(--text-tertiary)]">
            ☾
          </span>
        )}
      </Button>
    );
  };

  const Section = ({
    title,
    count,
    children,
  }: {
    title: string;
    count?: number;
    children: React.ReactNode;
  }) => (
    <section className="flex flex-col gap-[var(--space-3)]">
      <h2 className="text-[length:var(--text-md)] font-semibold text-[color:var(--text-primary)] m-0">
        {title}
        {count != null && (
          <span className="ml-[var(--space-2)] text-[length:var(--text-xs)] font-normal text-[color:var(--text-tertiary)]">
            {count}
          </span>
        )}
      </h2>
      {children}
    </section>
  );

  return (
    <div
      ref={containerRef}
      className="flex flex-col gap-[var(--space-8)] p-[var(--space-4)] px-[var(--page-content-padding)] overflow-y-auto h-full"
    >
      <header className="flex flex-col gap-[var(--space-0-5)]">
        <h1 className="text-[length:var(--text-xl)] font-semibold text-[color:var(--text-primary)] m-0">
          Design Tokens
        </h1>
        <p className="text-[length:var(--text-sm)] text-[color:var(--text-tertiary)] m-0">
          {lightMap.size + darkMap.size} declarations · resolved{" "}
          {dark ? "dark" : "light"} · {getString("hub-tab-tokens")}
        </p>
      </header>

      {/* 颜色：swatch 网格 */}
      <Section title="Colors">
        <div
          className="grid gap-[var(--space-2)]"
          style={{
            gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
          }}
        >
          {byGroup.color.map((name) => {
            const decl = darkMap.get(name) ?? lightMap.get(name) ?? "";
            const res = resolved[name] || decl;
            return (
              <Button
                key={name}
                variant="outline"
                size="sm"
                onClick={() => copy(name)}
                className="justify-start gap-[var(--space-2)] p-[var(--space-1-5)] rounded-[var(--radius-md)] bg-[var(--hub-bg-elev)] h-auto"
              >
                <span
                  className="w-8 h-8 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] shrink-0"
                  style={{ background: res }}
                />
                <span className="flex flex-col min-w-0">
                  <code className="text-[length:var(--text-2xs)] text-[color:var(--text-primary)] truncate">
                    {copied === name ? "✓ copied" : name}
                  </code>
                  <span className="text-[length:var(--text-2xs)] text-[color:var(--text-tertiary)] truncate">
                    {res}
                  </span>
                </span>
                {darkMap.has(name) && (
                  <span className="ml-auto text-[length:var(--text-2xs)]">
                    ☾
                  </span>
                )}
              </Button>
            );
          })}
        </div>
      </Section>

      {/* 间距：px 标尺 */}
      <Section title="Spacing">
        <div className="flex flex-col gap-[var(--space-1)]">
          {byGroup.spacing.map((name) => {
            const px = pxOf(resolved[name] ?? "") ?? 0;
            return (
              <div
                key={name}
                className="flex items-center gap-[var(--space-2)]"
              >
                <Row name={name} />
                <span
                  className="h-3 rounded-[var(--radius-xs)] bg-[var(--data-blue-medium)]"
                  style={{ width: `${Math.min(px * 4, 320)}px` }}
                />
                <span className="text-[length:var(--text-2xs)] text-[color:var(--text-tertiary)]">
                  {resolved[name]}
                </span>
              </div>
            );
          })}
        </div>
      </Section>

      {/* 圆角：样例盒 */}
      <Section title="Radius">
        <div className="flex flex-wrap gap-[var(--space-3)]">
          {byGroup.radius.map((name) => {
            const res = resolved[name] || "";
            return (
              <div
                key={name}
                className="flex flex-col items-center gap-[var(--space-1)]"
              >
                <span
                  className="w-12 h-12 bg-[var(--data-blue-bg)] border border-[var(--data-blue-medium)]"
                  style={{ borderRadius: res }}
                />
                <code className="text-[length:var(--text-2xs)] text-[color:var(--text-secondary)]">
                  {name}
                </code>
              </div>
            );
          })}
        </div>
      </Section>

      {/* 字号：样例字 */}
      <Section title="Typography">
        <div className="flex flex-col gap-[var(--space-1)]">
          {byGroup.text.map((name) => {
            const res = resolved[name] || "";
            const px = pxOf(res);
            return (
              <div
                key={name}
                className="flex items-baseline gap-[var(--space-3)]"
              >
                <Row name={name} />
                {px != null && (
                  <span
                    style={{ fontSize: res }}
                    className="text-[color:var(--text-primary)]"
                  >
                    Aa 字例 128
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {/* 阴影 / z / 其余：表格 */}
      {(["shadow", "z", "misc"] as const).map((g) =>
        byGroup[g].length ? (
          <Section
            key={g}
            title={g === "misc" ? "Misc" : g === "z" ? "Z-Index" : "Shadows"}
          >
            <div className="flex flex-col gap-[var(--space-1)]">
              {byGroup[g].map((name) => {
                const decl = darkMap.get(name) ?? lightMap.get(name) ?? "";
                return (
                  <div
                    key={name}
                    className="flex items-center gap-[var(--space-2)]"
                  >
                    <Row name={name} />
                    {g === "shadow" && (
                      <span
                        className="w-24 h-8 rounded-[var(--radius-sm)] bg-[var(--hub-bg-elev)] border border-[var(--hub-border-card)]"
                        style={{ boxShadow: resolved[name] || decl }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </Section>
        ) : null,
      )}
    </div>
  );
}
