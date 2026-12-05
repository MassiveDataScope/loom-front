import { vi } from "vitest";

/**
 * jsdom has no layout: give every element a 600 × 300 box so a virtualizer renders a window. The client box is
 * what @tanstack/virtual-core >= 3.19 reads for the scroll container; older versions read the offset box.
 */
export function stubJsdomLayout(): void {
  for (const [property, size] of [
    ["offsetWidth", 600],
    ["offsetHeight", 300],
    ["clientWidth", 600],
    ["clientHeight", 300],
  ] as const) {
    Object.defineProperty(HTMLElement.prototype, property, { configurable: true, get: () => size });
  }
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLElement.prototype.scrollTo = () => undefined;
}
