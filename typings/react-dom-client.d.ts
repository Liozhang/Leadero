/**
 * Minimal type stub for `react-dom/client` (createRoot/hydrateRoot API).
 *
 * `@types/react-dom` is not installed. This declares only the surface used by
 * src/react (createRoot + Root.render/unmount). If `@types/react-dom` is ever
 * added as a dependency, delete this file.
 */
declare module "react-dom/client" {
  import type { ReactElement } from "react";

  export interface Root {
    render(children: ReactElement | null): void;
    unmount(): void;
  }

  export interface CreateRootOptions {
    key?: string;
    // Other options omitted — not used by the app.
  }

  export function createRoot(
    container: Element | DocumentFragment,
    options?: CreateRootOptions,
  ): Root;

  export function hydrateRoot(
    container: Element | DocumentFragment,
    children: ReactElement,
    options?: CreateRootOptions,
  ): Root;
}
