import { describe, expect, it, vi } from "vitest";
import { NoticeCenter } from "../../../src/core/notice-center";
import type { NoticeInit } from "../../../src/core/notice";
import { EventNotices, type EventNotice, type EventNoticesOptions } from "../../../src/live/event-notices";
import type { ServerEvent, ServerEventSource } from "../../../src/live/server-event";
import { MemorySystemNotifier } from "../../../src/testing/live-doubles";

/** Hands the events a test emits to whoever listens. */
class FakeChannel implements ServerEventSource {
  readonly listeners = new Set<(event: ServerEvent) => void>();
  unsubscriptions = 0;

  onEvent(listener: (event: ServerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.unsubscriptions += 1;
      this.listeners.delete(listener);
    };
  }

  emit(id?: string, data = "done"): void {
    const event = id === undefined ? { type: "message", data } : { type: "message", data, id };
    for (const listener of this.listeners) listener(event);
  }
}

/** An `EventNotices` over a fake channel and a real centre, recording what reaches the centre. */
class Harness {
  readonly channel = new FakeChannel();
  readonly center = new NoticeCenter({ maxVisible: 2_000 });
  readonly system = new MemorySystemNotifier({ permission: "granted" });
  readonly raised: NoticeInit[] = [];
  readonly onProblem = vi.fn<(error: unknown) => void>();
  readonly notices: EventNotices;

  constructor(
    toNotice: (event: ServerEvent) => EventNotice | null = (event) => ({ tone: "info", title: event.data }),
    options: Partial<EventNoticesOptions> = {},
  ) {
    this.notices = new EventNotices({
      channel: this.channel,
      center: {
        notify: (init) => {
          this.raised.push(init);
          return this.center.notify(init);
        },
      },
      toNotice,
      system: this.system,
      onProblem: this.onProblem,
      ...options,
    });
  }

  get titlesOnShow(): string[] {
    return this.center.getSnapshot().visible.map((shown) => shown.notice.title);
  }
}

const READY = { tone: "success", title: "Export ready" } as const;

describe("EventNotices", () => {
  it("raises the notice the product gives for an event", () => {
    const harness = new Harness();
    harness.channel.emit("1", "Export ready");
    expect(harness.titlesOnShow).toEqual(["Export ready"]);
  });

  it("does nothing, and reports nothing, for an event that deserves no notice", () => {
    const harness = new Harness(() => null);
    harness.channel.emit("1");
    expect(harness.raised).toEqual([]);
    expect(harness.onProblem).not.toHaveBeenCalled();
    expect(harness.system.shown).toEqual([]);
  });

  it("hands the centre the fields of a NoticeInit and no other", () => {
    const action = { label: "Open", onSelect: () => {} };
    const init = { id: "n", tone: "info", title: "t", detail: "d", action, durationMs: 9000 } as const;
    const harness = new Harness(() => ({ ...init, key: "k", systemText: "s", extra: true }) as EventNotice);
    harness.channel.emit("1");
    expect(harness.raised).toEqual([init]);
    expect(Object.keys(harness.raised[0] ?? {}).sort()).toEqual(Object.keys(init).sort());
  });

  it("does not notify an event id twice, even once the notice was closed", () => {
    const harness = new Harness();
    harness.channel.emit("1");
    harness.center.clear();
    harness.channel.emit("1");
    expect(harness.raised).toHaveLength(1);
  });

  it("does not notify a key twice, whatever the ids of the events", () => {
    const harness = new Harness(() => ({ ...READY, key: "export-7" }));
    harness.channel.emit("1");
    harness.channel.emit("2");
    harness.channel.emit();
    expect(harness.raised).toHaveLength(1);
  });

  it("keeps keys and event ids apart", () => {
    const harness = new Harness((event) => (event.data === "keyed" ? { ...READY, key: "a" } : READY));
    harness.channel.emit("a", "plain");
    harness.channel.emit("b", "keyed");
    expect(harness.raised).toHaveLength(2);
  });

  it("notifies every event that has neither key nor id", () => {
    const harness = new Harness();
    harness.channel.emit();
    harness.channel.emit();
    expect(harness.raised).toHaveLength(2);
  });

  it("remembers the last 1,000 identities, and no more", () => {
    const harness = new Harness();
    for (let id = 0; id < 1_000; id += 1) harness.channel.emit(String(id));
    harness.channel.emit("0");
    expect(harness.raised).toHaveLength(1_000);
    harness.channel.emit("1000");
    harness.channel.emit("1");
    expect(harness.raised).toHaveLength(1_001);
    harness.channel.emit("0");
    expect(harness.raised).toHaveLength(1_002);
  });

  it("notifies once when the centre's own subscriber brings the same event back", () => {
    const harness = new Harness();
    let isBack = false;
    harness.center.subscribe(() => {
      if (isBack) return;
      isBack = true;
      harness.channel.emit("1");
    });
    harness.channel.emit("1");
    expect(harness.raised).toHaveLength(1);
  });

  it("lets a refused notice come again", () => {
    let title = "";
    const harness = new Harness(() => ({ tone: "info", title, systemText: "s" }));
    harness.channel.emit("1");
    expect(harness.onProblem).toHaveBeenCalledWith(expect.any(RangeError));
    expect(harness.system.shown).toEqual([]);
    title = "Fixed";
    harness.channel.emit("1");
    expect(harness.titlesOnShow).toEqual(["Fixed"]);
  });

  it("updates in place the notice that keeps its id", () => {
    const harness = new Harness((event) => ({ id: "job", tone: "info", title: event.data }));
    harness.channel.emit("1", "Running");
    harness.channel.emit("2", "Done");
    expect(harness.titlesOnShow).toEqual(["Done"]);
  });

  it.each([
    ["the notice's id when the product gave one", { id: "job", key: "k" }, "e1", "job"],
    ["the key", { key: "k" }, "e1", "key:k"],
    ["the event's id", {}, "e1", "id:e1"],
    ["nothing when there is no identity, so that no other tab replaces it", {}, undefined, undefined],
  ])("tags the system notification with %s", (_case, fields, eventId, tag) => {
    const harness = new Harness(() => ({ ...READY, ...fields, systemText: "Ready" }));
    harness.channel.emit(eventId);
    expect(harness.system.shown).toEqual([{ tag, text: "Ready" }]);
  });

  it.each([undefined, "", "  "])("sends no system notification for the text %j", (systemText) => {
    const show = vi.fn();
    const system = { permission: "granted" as const, requestPermission: vi.fn(), show };
    const harness = new Harness(() => ({ ...READY, systemText }), { system });
    harness.channel.emit("1");
    expect(harness.raised).toHaveLength(1);
    expect(show).not.toHaveBeenCalled();
  });

  it("works with no system notifier", () => {
    const harness = new Harness(() => ({ ...READY, systemText: "Ready" }), { system: undefined });
    harness.channel.emit("1");
    expect(harness.titlesOnShow).toEqual(["Export ready"]);
    expect(harness.onProblem).not.toHaveBeenCalled();
  });

  it("reports what toNotice throws, and never throws to the channel", () => {
    const failure = new Error("bad data");
    const harness = new Harness(() => {
      throw failure;
    });
    expect(() => harness.channel.emit("1")).not.toThrow();
    expect(harness.onProblem).toHaveBeenCalledWith(failure);
  });

  it("reports what the system notifier throws, and keeps the notice as notified", () => {
    const failure = new Error("blocked");
    const show = vi.fn(() => {
      throw failure;
    });
    const system = { permission: "granted" as const, requestPermission: vi.fn(), show };
    const harness = new Harness(() => ({ ...READY, systemText: "Ready" }), { system });
    expect(() => harness.channel.emit("1")).not.toThrow();
    harness.channel.emit("1");
    expect(harness.onProblem).toHaveBeenCalledExactlyOnceWith(failure);
    expect(harness.raised).toHaveLength(1);
  });

  it.each([
    [
      "onProblem throws",
      () => {
        throw new Error("reporter down");
      },
    ],
    ["there is no onProblem", undefined],
  ])("swallows a problem when %s", (_case, onProblem) => {
    const harness = new Harness(
      () => {
        throw new Error("bad data");
      },
      { onProblem },
    );
    expect(() => harness.channel.emit("1")).not.toThrow();
  });

  it("stops listening on dispose, which may be called twice", () => {
    const harness = new Harness();
    harness.notices.dispose();
    harness.notices.dispose();
    harness.channel.emit("1");
    expect(harness.raised).toEqual([]);
    expect(harness.channel.unsubscriptions).toBe(1);
  });
});
