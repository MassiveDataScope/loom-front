import { WebSessionTabs } from "../../src/session";
import { MemorySessionTabs } from "../../src/testing/session-doubles";
import { describeSessionTabsContract } from "../../src/testing/vitest/session-tabs.contract";

describeSessionTabsContract("MemorySessionTabs", () => {
  const first = new MemorySessionTabs();
  return { open: () => first.join() };
});

describeSessionTabsContract("WebSessionTabs", () => {
  const name = crypto.randomUUID();
  return { open: () => new WebSessionTabs({ name }) };
});
