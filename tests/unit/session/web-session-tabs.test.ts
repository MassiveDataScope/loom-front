import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSessionTabs, type SessionChange } from "../../../src/session";

describe("WebSessionTabs", () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    "ended",
    null,
    7,
    {},
    { kind: "renewed" },
    { kind: "ended" },
    { kind: "ended", reason: "none" },
    { kind: "ended", reason: "because" },
  ])("ignores %j from the channel", async (data) => {
    const name = crypto.randomUUID();
    const heard: SessionChange[] = [];
    new WebSessionTabs({ name }).onChange((change) => heard.push(change));
    const stranger = new BroadcastChannel(`loom-session:${name}`);
    stranger.postMessage(data);
    await settled();
    stranger.close();
    expect(heard).toEqual([]);
  });

  it("passes on only the closed vocabulary of a message that carries more", async () => {
    const name = crypto.randomUUID();
    const heard: SessionChange[] = [];
    new WebSessionTabs({ name }).onChange((change) => heard.push(change));
    const stranger = new BroadcastChannel(`loom-session:${name}`);
    stranger.postMessage({ kind: "started", account: "ada", token: "t" });
    stranger.postMessage({ kind: "ended", reason: "expired", token: "t" });
    await settled();
    stranger.close();
    expect(heard).toEqual([{ kind: "started" }, { kind: "ended", reason: "expired" }]);
  });

  it("sends nothing but the change itself", async () => {
    const name = crypto.randomUUID();
    const sent: unknown[] = [];
    const spy = new BroadcastChannel(`loom-session:${name}`);
    spy.onmessage = ({ data }) => sent.push(data);
    const change = { kind: "ended", reason: "signed_out", account: "ada" } as SessionChange;
    new WebSessionTabs({ name }).announce(change);
    await settled();
    spy.close();
    expect(sent).toEqual([{ kind: "ended", reason: "signed_out" }]);
  });

  it.each([
    ["has no BroadcastChannel nor locks", undefined],
    [
      "refuses to construct a channel",
      class {
        constructor() {
          throw new DOMException("sandboxed", "SecurityError");
        }
      },
    ],
    [
      "refuses to post",
      class {
        postMessage(): void {
          throw new DOMException("closed", "InvalidStateError");
        }
      },
    ],
  ])("goes on alone, throwing nothing, where the browser %s", async (_title, channel) => {
    vi.stubGlobal("BroadcastChannel", channel);
    vi.stubGlobal("navigator", {});
    const tabs = new WebSessionTabs({ name: "n" });
    const leave = tabs.onChange(() => undefined);
    expect(() => tabs.announce({ kind: "started" })).not.toThrow();
    leave();
    await expect(tabs.takeTurn(async () => 7)).resolves.toBe(7);
  });

  it.each([
    ["refuses the lock", { request: () => Promise.reject(new DOMException("sandboxed", "SecurityError")) }],
    [
      "throws on asking for it",
      {
        request: () => {
          throw new DOMException("sandboxed", "SecurityError");
        },
      },
    ],
  ])("runs the task once, on its own, where the browser %s", async (_title, locks) => {
    vi.stubGlobal("navigator", { locks });
    const task = vi.fn(async () => 7);
    await expect(new WebSessionTabs({ name: "n" }).takeTurn(task)).resolves.toBe(7);
    expect(task).toHaveBeenCalledOnce();
  });

  it("runs the task on its own where even reading navigator.locks throws", async () => {
    vi.stubGlobal("navigator", {
      get locks(): never {
        throw new DOMException("sandboxed", "SecurityError");
      },
    });
    await expect(new WebSessionTabs({ name: "n" }).takeTurn(async () => 7)).resolves.toBe(7);
  });

  it("never runs a failed task a second time", async () => {
    const failure = new Error("the task failed");
    const task = vi.fn(() => Promise.reject(failure));
    await expect(new WebSessionTabs({ name: crypto.randomUUID() }).takeTurn(task)).rejects.toBe(failure);
    expect(task).toHaveBeenCalledOnce();
  });
});
