/** The keys that reach every control: WebKit, as Safari does by default, skips buttons and links on a plain Tab. */
export function tabKeys(browserName: string): { readonly forward: string; readonly back: string } {
  const forward = browserName === "webkit" ? "Alt+Tab" : "Tab";
  return { forward, back: `Shift+${forward}` };
}
