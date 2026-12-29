import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { QueryStore, QueryStoreProvider, useCommand } from "../../../src/query";
import { QueryServer } from "../../support/query-server";
import { MODES, Probe, Screen } from "./probes";

afterEach(cleanup);

function Command({ server, refreshes }: { readonly server: QueryServer; readonly refreshes?: string[][] }) {
  const { state, send, reset } = useCommand({
    send: (name: string) => server.ask<string>(name, new AbortController().signal),
    refreshes,
  });
  return (
    <p>
      <button onClick={() => send("save")}>save</button>
      <button onClick={reset}>reset</button>
      {state.status === "done" ? `done ${state.value}` : null}
      {state.status === "failed" ? `failed ${state.error.code}` : null}
      {state.status === "idle" || state.status === "sending" ? state.status : null}
    </p>
  );
}

const click = (name: string) => act(async () => fireEvent.click(screen.getByText(name)));

describe.each(MODES)("useCommand in $mode", ({ isStrict }) => {
  async function start(refreshes: string[][] | undefined = [["list"]]) {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const list = <Probe key="list" read={server.read("list")} />;
    await view.show([list, <Command key="command" server={server} refreshes={refreshes} />]);
    await act(async () => server.answer("list", "one"));
    return { server, view, list };
  }

  it("sends once however many times it is asked in the same tick, and again once done", async () => {
    const { server, view } = await start();
    await act(async () => {
      fireEvent.click(screen.getByText("save"));
      fireEvent.click(screen.getByText("save"));
    });
    await click("reset");
    await click("save");
    expect(server.countOf("save")).toBe(1);
    expect(view.text).toContain("sending");
    await act(async () => server.answer("save", "it"));
    expect(view.text).toContain("done it");
    expect(server.countOf("list")).toBe(2);
    await click("reset");
    expect(view.text).toContain("idle");
    await click("save");
    expect(server.countOf("save")).toBe(2);
  });

  it.each([
    ["an unknown outcome", ApiError.fromUnknownOutcome(), "unconfirmed", 2],
    ["a refusal", ApiError.fromLoomBody(409, undefined), "http_409", 1],
    ["a network failure", ApiError.fromNetworkFailure(null), "network_error", 1],
  ])("after %s says so, never sends again and reads what it should", async (_, error, code, reads) => {
    const { server, view } = await start();
    await click("save");
    await act(async () => server.fail("save", error));
    expect(view.text).toContain(`failed ${code}`);
    expect(server.countOf("save")).toBe(1);
    expect(server.countOf("list")).toBe(reads);
  });

  it("refreshes nothing when it declares nothing", async () => {
    const { server } = await start([]);
    await click("save");
    await act(async () => server.answer("save", "it"));
    expect(server.countOf("list")).toBe(1);
  });

  it("is not cancelled by unmounting, and still refreshes", async () => {
    const { server, view, list } = await start();
    await click("save");
    await view.show([list]);
    await act(async () => server.answer("save", "it"));
    expect(server.cancelledOf("save")).toBe(0);
    expect(server.countOf("list")).toBe(2);
  });
});

it("gives a command to the store now provided, and lets the earlier one finish its refreshes", async () => {
  const server = new QueryServer();
  const [first, second] = [new QueryStore(), new QueryStore()];
  const refreshed = [vi.spyOn(first, "refresh"), vi.spyOn(second, "refresh")] as const;
  const under = (store: QueryStore) => (
    <QueryStoreProvider store={store}>
      <Command server={server} refreshes={[["list"]]} />
    </QueryStoreProvider>
  );
  const view = render(under(first));
  await click("save");
  view.rerender(under(second));
  expect(view.container.textContent).toContain("idle");
  await click("save");
  expect(server.countOf("save")).toBe(2);
  await act(async () => server.requestsFor("save")[0]?.answer("first"));
  expect(view.container.textContent).toContain("sending");
  expect(refreshed[0]).toHaveBeenCalledOnce();
  expect(refreshed[1]).not.toHaveBeenCalled();
  await act(async () => server.answer("save", "second"));
  expect(view.container.textContent).toContain("done second");
  expect(refreshed[1]).toHaveBeenCalledOnce();
});
