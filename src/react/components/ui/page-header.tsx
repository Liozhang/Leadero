/**
 * PageHeader — unified transparent page title bar for Hub panes.
 *
 * Replaces the three identical copies in Home / Search / Following
 * (hub-home-header, hub-search-header, hub-following-header).
 *
 * @module react/components/ui/page-header
 */

import * as React from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** Page title (rendered as h1) */
  title: string;
  /** Optional subtitle / description */
  sub?: string;
  /** Top + horizontal padding. Default true (Search / Following style).
   *  Home passes false because its own layout supplies the spacing. */
  padded?: boolean;
  /** Extra class for the wrapper */
  className?: string;
}

function PageHeader({
  title,
  sub,
  padded = true,
  className,
}: PageHeaderProps): React.ReactElement {
  return (
    <header
      data-slot="page-header"
      className={cn(
        "flex flex-col gap-[var(--space-0-5)]",
        padded && "pt-[var(--space-4)] px-[var(--page-content-padding)]",
        className,
      )}
    >
      <h1
        data-slot="page-title"
        className="font-sans text-xl font-semibold -tracking-[0.01em] text-[var(--fill-primary)] leading-tight m-0"
      >
        {title}
      </h1>
      {sub && (
        <p
          data-slot="page-sub"
          className="text-sm text-[var(--fill-tertiary)] max-w-[480px] m-0"
        >
          {sub}
        </p>
      )}
    </header>
  );
}

export { PageHeader };
export default PageHeader;
