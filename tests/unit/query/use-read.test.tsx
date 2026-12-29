import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { Suspense, use, useLayoutEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { QueryStore, useRead, type Read } from "../../../src/query";
import { QueryServer } from "../../support/query-server";
import { MODES, Probe, Screen } from "./probes";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const five = (read: Read<string>) => [1, 2, 3, 4, 5].map((n) => <Probe key={n} label={`${n}`} read={read} />);

function NeverDrawn({ read }: { readonly read: Read<string> }) {
  useRead(read);
  return <>{use(new Promise<never>(() => undefined))}</>;
}

describe.each(MODES)("useRead in $mode", ({ isStrict }) => {
  it("asks once for five components with one key, and paints all of them", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(five(server.read("list")));
    await act(async () => server.answer("list", "two"));
    expect(server.countOf("list")).toBe(1);
    expect(view.text.match(/\[two\]/g)).toHaveLength(5);
  });

  it("asks while drawing, before any effect has run", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(
      <Suspense fallback="waiting">
        <NeverDrawn read={server.read("list")} />
      </Suspense>,
    );
    expect(view.text).toBe("waiting");
    expect(server.countOf("list")).toBe(1);
  });

  it("cancels once nobody waits, and not when one of two leaves", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("list");
    await view.show([<Probe key="a" read={read} />, <Probe key="b" read={read} />]);
    await view.show([<Probe key="a" read={read} />]);
    expect(server.cancelledOf("list")).toBe(0);
    await view.show([]);
    expect(server.cancelledOf("list")).toBe(1);
    expect(server.countOf("list")).toBe(1);
  });

  it("writes nothing with the late answer of a cancelled read, and asks again on return", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("list");
    await view.show(<Probe read={read} />);
    await view.show(null);
    await act(async () => server.answer("list", "late"));
    expect(view.store.peek(read)).toBeUndefined();
    await view.show(<Probe read={read} />);
    expect(server.countOf("list")).toBe(2);
    expect(view.text).toContain("[loading]");
  });

  it("asks nothing on coming back while fresh, and reads again once stale", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("list", 1000);
    await view.show(<Probe read={read} />);
    await act(async () => server.answer("list", "one"));
    await view.show(null);
    await view.show(<Probe read={read} />);
    expect(server.countOf("list")).toBe(1);
    await view.show(null);
    vi.setSystemTime(Date.now() + 1001);
    await view.show(<Probe read={read} />);
    expect(server.countOf("list")).toBe(2);
    expect(view.text).toContain("[one refreshing]");
  });

  it("asks nothing on drawing again, even with a key built anew and a value already stale", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(<Probe read={server.read("list", 1000)} />);
    await act(async () => server.answer("list", "one"));
    vi.setSystemTime(Date.now() + 5000);
    await view.show(<Probe read={server.read("list", 1000)} />);
    await view.show(<Probe read={server.read("list", 1000)} />);
    expect(server.countOf("list")).toBe(1);
  });

  it("asks what one screen needs at once, not on drawing a child", async () => {
    const server = new QueryServer();
    function Both() {
      useRead(server.read("record"));
      useRead(server.read("history"));
      return null;
    }
    await new Screen(isStrict).show(<Both />);
    expect(server.asked.map(({ name }) => name)).toEqual(["record", "history"]);
  });

  it("keeps the list when the record changes, and starts the detail from what was put", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const list = server.read("list");
    const detail = (id: string) => server.read(`detail/${id}`);
    await view.show([<Probe key="list" read={list} />, <Probe key="detail" read={detail("a")} />]);
    await act(async () => server.answer("list", "a,b"));
    await act(async () => view.store.put(detail("b"), "summary b"));
    await view.show([<Probe key="list" read={list} />, <Probe key="detail" read={detail("b")} />]);
    expect(server.countOf("list")).toBe(1);
    expect(view.text).toContain("[summary b refreshing]");
    expect(view.store.peek(detail("b"))).toBeUndefined();
    expect(server.cancelledOf("detail/a")).toBe(1);
    await act(async () => server.answer("detail/b", "whole b"));
    expect(view.text).toContain("[whole b]");
    expect(view.store.peek(detail("b"))).toBe("whole b");
    expect(server.countOf("detail/b")).toBe(1);
  });

  it("does not count as read what was put, even over a request that is then cancelled", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict, new QueryStore({ freshForMs: Infinity }));
    const read = server.read("record");
    await view.show(<Probe read={read} />);
    await act(async () => view.store.put(read, "by hand"));
    await view.show(null);
    await view.show(<Probe read={read} />);
    // The first, the one that replaced it on putting, and the one on return.
    expect(server.countOf("record")).toBe(3);
    expect(view.store.peek(read)).toBeUndefined();
  });

  it("gives every failure as an ApiError, with one request and no retry of its own", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(five(server.read("list")));
    await act(async () => server.fail("list", new TypeError("boom")));
    expect(view.text.match(/\[failed request_failed\]/g)).toHaveLength(5);
    expect(server.countOf("list")).toBe(1);
  });

  it("retries once for however many ask, hiding the failure meanwhile", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(five(server.read("list")));
    await act(async () => server.fail("list", ApiError.fromNetworkFailure(null)));
    await act(async () => {
      for (const n of [1, 2, 3, 4, 5]) fireEvent.click(screen.getByText(`retry ${n}`));
    });
    expect(server.countOf("list")).toBe(2);
    expect(view.text).not.toContain("failed");
    await act(async () => server.answer("list", "back"));
    expect(view.text.match(/\[back\]/g)).toHaveLength(5);
  });

  it("refreshes once per key, coalesced, keeping what was shown and what failed to refresh", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(five(server.read("list")));
    await act(async () => server.answer("list", "one"));
    await act(async () => {
      view.store.refresh();
      view.store.refresh(["list"]);
    });
    expect(server.countOf("list")).toBe(2);
    expect(view.text).toContain("[one refreshing]");
    await act(async () => server.fail("list", ApiError.fromNetworkFailure(null)));
    expect(view.text).toContain("[one !network_error]");
    await act(async () => view.store.refresh());
    expect(view.text).toContain("[one refreshing]");
    expect(view.text).not.toContain("!");
    expect(server.countOf("list")).toBe(3);
  });

  it("refreshes only the prefixes asked, and marks what nobody watches to be read on return", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const [seen, hidden, other] = [server.read("list/seen"), server.read("list/hidden"), server.read("other")];
    await view.show([<Probe key="1" read={seen} />, <Probe key="2" read={hidden} />, <Probe key="3" read={other} />]);
    await act(async () => server.asked.forEach((request) => request.answer("x")));
    await view.show([<Probe key="1" read={seen} />, <Probe key="3" read={other} />]);
    await act(async () => view.store.refresh(["list"]));
    expect([server.countOf("list/seen"), server.countOf("list/hidden"), server.countOf("other")]).toEqual([2, 1, 1]);
    await view.show(<Probe key="2" read={hidden} />);
    expect(server.countOf("list/hidden")).toBe(2);
  });

  it("reads again what was refreshed between drawing a screen and mounting it", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("list");
    await view.show(<Probe read={read} />);
    await act(async () => server.answer("list", "one"));
    await view.show(null);
    let isRefreshed = false;
    function RefreshesBeforeWatching() {
      useLayoutEffect(() => {
        if (!isRefreshed) view.store.refresh();
        isRefreshed = true;
      }, []);
      return <Probe read={read} />;
    }
    await view.show(<RefreshesBeforeWatching />);
    expect(server.countOf("list")).toBe(2);
    expect(view.text).toContain("[one refreshing]");
  });

  it("asks again for a stale key another component watches without React objecting", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const complaints = vi.spyOn(console, "error");
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("list", 1000);
    await view.show([<Probe key="1" read={read} />]);
    await act(async () => server.answer("list", "one"));
    vi.setSystemTime(Date.now() + 1001);
    await view.show([<Probe key="1" read={read} />, <Probe key="2" read={read} />]);
    expect(server.countOf("list")).toBe(2);
    expect(view.text.match(/\[one refreshing\]/g)).toHaveLength(2);
    expect(complaints).not.toHaveBeenCalled();
    complaints.mockRestore();
  });

  it.each([
    ["a first read", false],
    ["a later read", true],
  ])("keeps what is put over %s under way until a newer answer", async (_, hasData) => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("record");
    await view.show(<Probe read={read} />);
    if (hasData) {
      await act(async () => server.answer("record", "zero"));
      await act(async () => view.store.refresh());
    }
    const older = server.asked.at(-1);
    const before = server.asked.length;
    await act(async () => view.store.put(read, "by hand"));
    expect(older?.signal.aborted).toBe(true);
    expect(server.asked).toHaveLength(before + 1);
    await act(async () => older?.answer("older"));
    expect(view.text).toContain("[by hand refreshing]");
    expect(view.store.peek(read)).toBe(hasData ? "zero" : undefined);
    await act(async () => server.answer("record", "newer"));
    expect(view.text).toContain("[newer]");
    expect(server.asked).toHaveLength(before + 1);
  });

  it("asks nothing more for what is put with no request under way", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("record");
    await view.show(<Probe read={read} />);
    await act(async () => server.answer("record", "zero"));
    await act(async () => view.store.put(read, "by hand"));
    await view.show(null);
    await act(async () => view.store.put(read, "again"));
    expect(server.countOf("record")).toBe(1);
  });

  it("reads what was put over a request nobody watches yet, once somebody mounts", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("record");
    let isPut = false;
    function PutsBeforeWatching() {
      useLayoutEffect(() => {
        if (!isPut) view.store.put(read, "by hand");
        isPut = true;
      }, []);
      return <Probe read={read} />;
    }
    await view.show(<PutsBeforeWatching />);
    expect(server.cancelledOf("record")).toBe(1);
    expect(server.countOf("record")).toBe(2);
    expect(view.text).toContain("[by hand refreshing]");
  });

  it.each([
    ["a first read", false],
    ["a later read", true],
  ])("does not accept the answer of %s started before a refresh", async (_, hasData) => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const read = server.read("list");
    await view.show(<Probe read={read} />);
    if (hasData) {
      await act(async () => server.answer("list", "zero"));
      await act(async () => view.store.refresh());
    }
    const older = server.asked.at(-1);
    await act(async () => view.store.refresh());
    expect(older?.signal.aborted).toBe(true);
    await act(async () => older?.answer("older"));
    expect(view.text).not.toContain("older");
    await act(async () => server.answer("list", "newer"));
    expect(view.text).toContain("[newer]");
  });
});
