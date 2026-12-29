import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core";
import { QueryStore, QueryStoreProvider, QueryView, useRead, type Read, type ReadState } from "../../../src/query";
import { Session } from "../../../src/session";
import { MemorySessionGateway, MemorySessionTabs } from "../../../src/testing";
import { QueryServer } from "../../support/query-server";
import { MODES, Probe, Screen } from "./probes";

afterEach(cleanup);

const ANA = { id: "ana", name: "Ana", roles: [] };
const BOB = { id: "bob", name: "Bob", roles: [] };

/** One probe over a list whose page a test turns, keeping the previous answer unless told not to. */
class Pages {
  readonly server = new QueryServer();
  readonly painted: string[] = [];
  private readonly view: Screen;

  constructor(
    isStrict: boolean,
    store?: QueryStore,
    private readonly keepsPrevious = true,
  ) {
    this.view = new Screen(isStrict, store);
  }

  turnTo(name: string): Promise<void> {
    return this.view.show(
      <Probe
        read={this.server.read(name)}
        keepsPrevious={this.keepsPrevious}
        onPaint={(words) => this.painted.push(words)}
      />,
    );
  }

  answer(name: string, value: string): Promise<void> {
    return act(async () => this.server.answer(name, value));
  }

  fail(name: string): Promise<void> {
    return act(async () => this.server.fail(name, ApiError.fromClientFailure("request_failed", "Broken")));
  }

  get text(): string {
    return this.view.text;
  }
}

function retry(): Promise<void> {
  return act(async () => {
    fireEvent.click(screen.getByText("retry probe"));
  });
}

describe.each(MODES)("useRead keeping the previous answer in $mode", ({ isStrict }) => {
  it("shows it, marked as previous and refreshing, until the new key has its own", async () => {
    const pages = new Pages(isStrict);
    await pages.turnTo("a");
    await pages.answer("a", "A");
    await pages.turnTo("b");
    expect(pages.text).toContain("[A previous refreshing]");
    await pages.answer("b", "B");
    expect(pages.text).toContain("[B]");
  });

  it("does not carry over the failed refresh of the previous key", async () => {
    const store = new QueryStore();
    const pages = new Pages(isStrict, store);
    await pages.turnTo("a");
    await pages.answer("a", "A");
    await act(async () => store.refresh());
    await pages.fail("a");
    expect(pages.text).toContain("[A !request_failed]");
    await pages.turnTo("b");
    expect(pages.text).toContain("[A previous refreshing]");
  });

  it("paints what the cache already has for the new key", async () => {
    const pages = new Pages(isStrict);
    await pages.turnTo("a");
    await pages.answer("a", "A");
    await pages.turnTo("b");
    await pages.answer("b", "B");
    const before = pages.painted.length;
    await pages.turnTo("a");
    expect(pages.painted.slice(before)).toEqual(expect.arrayContaining(["A"]));
    expect(pages.painted.slice(before).join()).not.toContain("previous");
    expect(pages.server.countOf("a")).toBe(1);
  });

  it("is loading on the first read, and failed if that fails", async () => {
    const pages = new Pages(isStrict);
    await pages.turnTo("a");
    expect(pages.text).toContain("[loading]");
    await pages.fail("a");
    expect(pages.text).toContain("[failed request_failed]");
  });

  it("says the failure of the new key, and shows the previous answer again while retrying", async () => {
    const pages = new Pages(isStrict);
    await pages.turnTo("a");
    await pages.answer("a", "A");
    await pages.turnTo("b");
    await pages.fail("b");
    expect(pages.text).toContain("[failed request_failed]");
    await retry();
    expect(pages.text).toContain("[A previous refreshing]");
    expect(pages.server.countOf("a")).toBe(1);
    expect(pages.server.countOf("b")).toBe(2);
    await pages.answer("b", "B");
    expect(pages.text).toContain("[B]");
  });

  it("keeps the last answer shown, not the key in between, and cancels what was left", async () => {
    const pages = new Pages(isStrict);
    await pages.turnTo("a");
    await pages.answer("a", "A");
    await pages.turnTo("b");
    await pages.turnTo("c");
    expect(pages.text).toContain("[A previous refreshing]");
    expect(pages.server.cancelledOf("b")).toBe(1);
    await pages.answer("b", "B");
    expect(pages.text).toContain("[A previous refreshing]");
  });

  it("changes nothing without the option", async () => {
    const pages = new Pages(isStrict, undefined, false);
    await pages.turnTo("a");
    await pages.answer("a", "A");
    await pages.turnTo("b");
    expect(pages.text).toContain("[loading]");
    expect(pages.painted.join()).not.toContain("previous");
  });

  it("says in every ready state whether it is previous", async () => {
    const server = new QueryServer();
    const states: ReadState<string>[] = [];
    const Spy = ({ read }: { readonly read: Read<string> }) => {
      states.push(useRead(read).state);
      return null;
    };
    await new Screen(isStrict).show(<Spy read={server.read("a")} />);
    await act(async () => server.answer("a", "A"));
    expect(states.at(-1)).toMatchObject({ status: "ready", isPrevious: false });
  });

  it("leaves QueryView drawing the same content, which keeps its place and focus", async () => {
    const server = new QueryServer();
    const view = new Screen(isStrict);
    const List = ({ read }: { readonly read: Read<string> }) => (
      <QueryView query={useRead(read, { keepsPrevious: true })}>{(value) => <button>{value}</button>}</QueryView>
    );
    await view.show(<List read={server.read("a")} />);
    await act(async () => server.answer("a", "A"));
    const button = screen.getByRole("button", { name: "A" });
    button.focus();
    await view.show(<List read={server.read("b")} />);
    await act(async () => server.answer("b", "B"));
    expect(screen.getByRole("button", { name: "B" })).toBe(button);
    expect(document.activeElement).toBe(button);
  });

  it("settles on an answer that is not equal to itself", async () => {
    const view = new Screen(isStrict);
    const read: Read<number> = { key: ["nan"], load: async () => Number.NaN };
    const Spy = () => {
      const { state } = useRead(read, { keepsPrevious: true });
      return <p>{state.status === "ready" ? String(state.value) : "loading"}</p>;
    };
    await view.show(<Spy />);
    await act(async () => undefined);
    expect(view.text).toBe("NaN");
  });
});

/** Ana reading page `a`, with a real `Session` and a store that follows it. */
class SignedIn {
  readonly gateway = new MemorySessionGateway({ account: ANA });
  readonly session = new Session({ gateway: this.gateway, tabs: new MemorySessionTabs() });
  readonly pages: Pages;

  private constructor(isStrict: boolean) {
    this.pages = new Pages(isStrict, new QueryStore({ session: this.session }));
  }

  static async start(isStrict: boolean): Promise<SignedIn> {
    const product = new SignedIn(isStrict);
    await act(() => product.session.start());
    await product.pages.turnTo("a");
    await product.pages.answer("a", "Ana's");
    return product;
  }

  readonly endings = {
    "the session ending": async () => {
      this.gateway.expire();
      await this.session.renew(this.session.epoch);
    },
    "a sign-out": () => this.session.signOut(),
    "another person": async () => {
      this.gateway.signIn(BOB);
      await this.session.renew(this.session.epoch);
    },
  };
}

const ENDINGS = ["the session ending", "a sign-out", "another person"] as const;

describe.each(MODES)("a previous answer and the session in $mode", ({ isStrict }) => {
  it.each(ENDINGS)("is in no paint after %s", async (ending) => {
    const { pages, endings } = await SignedIn.start(isStrict);
    await pages.turnTo("b");
    expect(pages.text).toContain("[Ana's previous refreshing]");
    const before = pages.painted.length;

    await act(() => endings[ending]());
    await pages.turnTo("c");

    expect(pages.painted.length).toBeGreaterThan(before);
    expect(pages.painted.slice(before).join()).not.toContain("Ana's");
  });

  it("is not there for whoever signs in next", async () => {
    const product = await SignedIn.start(isStrict);
    const { pages, session, gateway } = product;
    await act(() => product.endings["a sign-out"]());
    const before = pages.painted.length;
    gateway.signIn(BOB);
    await act(() => session.start());
    await pages.turnTo("b");
    expect(pages.painted.slice(before).join()).not.toContain("Ana's");
    expect(pages.text).toContain("[loading]");
  });

  it("is in no paint of another store put in its place", async () => {
    const server = new QueryServer();
    const painted: string[] = [];
    const view = (store: QueryStore, name: string) => (
      <QueryStoreProvider store={store}>
        <Probe read={server.read(name)} keepsPrevious onPaint={(words) => painted.push(words)} />
      </QueryStoreProvider>
    );
    const screenOf = render(view(new QueryStore(), "a"), { reactStrictMode: isStrict });
    await act(async () => server.answer("a", "Ana's"));
    expect(painted.at(-1)).toBe("Ana's");
    const before = painted.length;

    await act(async () => screenOf.rerender(view(new QueryStore(), "b")));

    expect(painted.length).toBeGreaterThan(before);
    expect(painted.slice(before).join()).not.toContain("Ana's");
  });

  it("is still there after a renewal", async () => {
    const { pages, session } = await SignedIn.start(isStrict);
    await act(() => session.renew(session.epoch));
    await pages.turnTo("b");
    expect(pages.text).toContain("[Ana's previous refreshing]");
  });
});
