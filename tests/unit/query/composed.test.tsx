import { act, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core";
import { QueryServer } from "../../support/query-server";
import { MODES, Probe, Screen } from "./probes";

afterEach(cleanup);

describe.each(MODES)("composed reads in $mode", ({ isStrict }) => {
  it("does not ask for a part already cached", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const part = server.read("part");
    await view.show(<Probe read={part} />);
    await act(async () => server.answer("part", "p"));
    await view.show(<Probe read={server.composed("whole", [part, server.read("other")])} />);
    await act(async () => server.answer("other", "o"));
    expect(view.text).toContain("[p,o]");
    expect(server.countOf("part")).toBe(1);
  });

  it("asks once for a part two reads and a component share", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const part = server.read("part");
    await view.show([
      <Probe key="1" read={server.composed("first", [part])} />,
      <Probe key="2" read={server.composed("second", [part])} />,
      <Probe key="3" read={part} />,
    ]);
    await act(async () => server.answer("part", "p"));
    expect(view.text).toBe("[p]retry probe[p]retry probe[p]retry probe");
    expect(server.countOf("part")).toBe(1);
  });

  it("keeps a part another still awaits when one parent leaves, and cancels it with the last", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const part = server.read("part");
    const first = <Probe key="1" read={server.composed("first", [part])} />;
    const second = <Probe key="2" read={server.composed("second", [part])} />;
    await view.show([first, second]);
    await view.show([second]);
    expect(server.cancelledOf("part")).toBe(0);
    await view.show([]);
    expect(server.cancelledOf("part")).toBe(1);
    expect(server.countOf("part")).toBe(1);
  });

  it("cancels the parts of parts", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const inner = server.composed("inner", [server.read("leaf")]);
    await view.show(<Probe read={server.composed("outer", [inner])} />);
    await view.show(null);
    expect(server.cancelledOf("leaf")).toBe(1);
  });

  it("keeps the part a component watches when the parent leaves", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const part = server.read("part");
    const watched = <Probe key="1" read={part} />;
    await view.show([watched, <Probe key="2" read={server.composed("whole", [part])} />]);
    await view.show([watched]);
    expect(server.cancelledOf("part")).toBe(0);
  });

  it("fails with what its part failed with", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(<Probe read={server.composed("whole", [server.read("part")])} />);
    await act(async () => server.fail("part", ApiError.fromNetworkFailure(null)));
    expect(view.text).toContain("[failed network_error]");
  });

  it.each([
    ["everything", [] as string[][]],
    ["only the part", [["part"]]],
  ])("reads the part again when %s is refreshed while it is awaited", async (_, prefixes) => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(<Probe read={server.composed("whole", [server.read("part")])} />);
    const older = server.asked.at(-1);
    await act(async () => view.store.refresh(...prefixes));
    await act(async () => older?.answer("older"));
    await act(async () => server.answer("part", "newer"));
    expect(view.text).toContain("[newer]");
    expect(server.countOf("part")).toBe(2);
  });

  it("gives a composed read the newer answer of a part that was put while it waited", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const part = server.read("part");
    await view.show(<Probe read={server.composed("whole", [part])} />);
    const older = server.asked.at(-1);
    await act(async () => view.store.put(part, "by hand"));
    await act(async () => older?.answer("older"));
    expect(view.text).toContain("[loading]");
    await act(async () => server.answer("part", "newer"));
    expect(view.text).toContain("[newer]");
    expect(server.countOf("part")).toBe(2);
  });

  it("reads a settled part again when everything is refreshed", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    await view.show(<Probe read={server.composed("whole", [server.read("part")])} />);
    await act(async () => server.answer("part", "old"));
    await act(async () => view.store.refresh());
    await act(async () => server.answer("part", "new"));
    expect(view.text).toContain("[new]");
    expect(server.countOf("part")).toBe(2);
  });
});
