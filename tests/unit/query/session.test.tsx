import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { QueryStore, useCommand } from "../../../src/query";
import { Session } from "../../../src/session";
import { MemorySessionGateway, MemorySessionTabs } from "../../../src/testing";
import { QueryServer } from "../../support/query-server";
import { MODES, Probe, Screen } from "./probes";

afterEach(cleanup);

const ANA = { id: "ana", name: "Ana", roles: [] };
const BOB = { id: "bob", name: "Bob", roles: [] };

/** A product with someone signed in, its real `Session` and a store that follows it. */
class SignedIn {
  readonly gateway = new MemorySessionGateway({ account: ANA });
  readonly session = new Session({ gateway: this.gateway, tabs: new MemorySessionTabs() });
  readonly store = new QueryStore({ session: this.session });
  readonly server = new QueryServer();

  static async start(): Promise<SignedIn> {
    const product = new SignedIn();
    await act(() => product.session.start());
    return product;
  }

  /** The ways the person in front of the product can stop being Ana. */
  readonly endings = {
    "the session ending": async () => {
      this.gateway.expire();
      await this.session.renew(this.session.epoch);
    },
    "a sign-out": () => this.session.signOut(),
    "another person, found on renewing": async () => {
      this.gateway.signIn(BOB);
      await this.session.renew(this.session.epoch);
    },
    "another person, found on reading the account": async () => {
      this.gateway.signIn(BOB);
      await this.session.refreshAccount();
    },
  };

  async comeBack(): Promise<void> {
    this.gateway.signIn(BOB);
    await act(() => this.session.start());
  }
}

const ENDINGS = [
  "the session ending",
  "a sign-out",
  "another person, found on renewing",
  "another person, found on reading the account",
] as const;

function Rename({ server }: { readonly server: QueryServer }) {
  const { state, send } = useCommand({
    send: () => server.ask<string>("rename", new AbortController().signal),
    refreshes: [["record"]],
  });
  return (
    <p>
      <button onClick={() => send(undefined)}>rename</button>command {state.status}
    </p>
  );
}

describe.each(MODES)("a store with a session in $mode", ({ isStrict }) => {
  it.each(ENDINGS)("lets nothing of the previous person through after %s", async (ending) => {
    const product = await SignedIn.start();
    const { server, store } = product;
    const view = new Screen(isStrict, store);
    const record = server.read("record");
    const whole = server.composed("whole", [server.read("part")]);
    const screenContent = [
      <Probe key="1" read={record} />,
      <Probe key="2" read={server.read("slow")} />,
      <Probe key="3" read={whole} />,
      <Rename key="4" server={server} />,
    ];
    await view.show(screenContent);
    await act(async () => server.answer("record", "Ana's record"));
    await act(async () => fireEvent.click(screen.getByText("rename")));
    const inFlight = [...server.asked];

    await act(() => product.endings[ending]());

    expect(server.requestsFor("slow")[0]?.signal.aborted).toBe(true);
    expect(server.requestsFor("part")[0]?.signal.aborted).toBe(true);
    expect(view.text).not.toContain("Ana's");
    expect(store.peek(record)).toBeUndefined();
    expect(view.text).toContain("command idle");

    await act(async () => inFlight.forEach((request) => request.answer("Ana's late")));

    expect(view.text).not.toContain("Ana's");
    expect(view.text).toContain("command idle");
    expect(store.peek(record)).toBeUndefined();
    expect(store.peek(whole)).toBeUndefined();
    expect(
      store.client
        .getQueryCache()
        .getAll()
        .some(({ state }) => String(state.data).includes("Ana")),
    ).toBe(false);
  });

  it.each(["the session ending", "a sign-out"] as const)(
    "asks nothing while closed after %s, and reads what is mounted on the next",
    async (ending) => {
      const product = await SignedIn.start();
      const { server, store } = product;
      const view = new Screen(isStrict, store);
      const record = server.read("record");
      await view.show(<Probe key="1" read={record} />);
      await act(() => product.endings[ending]());
      const before = server.asked.length;

      await act(async () => {
        store.refresh();
        store.put(record, "by hand");
        fireEvent.click(screen.getByText("retry probe"));
      });
      await view.show([<Probe key="1" read={record} />, <Probe key="2" label="2" read={server.read("new")} />]);
      await view.show([<Probe key="1" read={record} />, <Rename key="3" server={server} />]);
      await act(async () => fireEvent.click(screen.getByText("rename")));
      expect(server.asked.length).toBe(before);
      expect(view.text).toContain("[loading]");
      expect(view.text).toContain("command idle");

      await product.comeBack();
      expect(server.asked.length).toBe(before + 1);
      await act(async () => server.answer("record", "Bob's"));
      expect(view.text).toContain("[Bob's]");
    },
  );

  it("reads again for the person who takes over", async () => {
    const product = await SignedIn.start();
    const view = new Screen(isStrict, product.store);
    await view.show(<Probe read={product.server.read("record")} />);
    await act(async () => product.server.answer("record", "Ana's"));
    await act(() => product.endings["another person, found on reading the account"]());
    expect(product.server.countOf("record")).toBe(2);
    await act(async () => product.server.answer("record", "Bob's"));
    expect(view.text).toContain("[Bob's]");
  });

  it("empties nothing on renewal", async () => {
    const product = await SignedIn.start();
    const view = new Screen(isStrict, product.store);
    const record = product.server.read("record");
    await view.show([<Probe key="1" read={record} />, <Probe key="2" read={product.server.read("slow")} />]);
    await act(async () => product.server.answer("record", "Ana's"));
    await act(() => product.session.renew(product.session.epoch));
    expect(product.gateway.renewals).toBe(1);
    expect(view.text).toContain("[Ana's]");
    expect(product.server.asked).toHaveLength(2);
    expect(product.server.cancelledOf("slow")).toBe(0);
  });

  it("lets go of the session and cancels when disposed", async () => {
    const product = await SignedIn.start();
    const view = new Screen(isStrict, product.store);
    await view.show(<Probe read={product.server.read("record")} />);
    await act(async () => product.store.dispose());
    expect(product.server.cancelledOf("record")).toBe(1);
    await act(() => product.session.signOut());
    await product.comeBack();
    expect(product.server.countOf("record")).toBe(1);
  });
});

it("gives nothing through peek to whoever hears of the end before the store does", async () => {
  const gateway = new MemorySessionGateway({ account: ANA });
  const session = new Session({ gateway, tabs: new MemorySessionTabs() });
  await session.start();
  const server = new QueryServer();
  const record = server.read("record");
  let seen: unknown = "not asked";
  session.signal.addEventListener("abort", () => (seen = store.peek(record)));
  const store = new QueryStore({ session });
  await new Screen(false, store).show(<Probe read={record} />);
  await act(async () => server.answer("record", "Ana's"));
  await act(() => session.signOut());
  expect(seen).toBeUndefined();
});

it("is closed from the start for a session already over", async () => {
  const product = await SignedIn.start();
  await act(() => product.session.signOut());
  const store = new QueryStore({ session: product.session });
  const view = new Screen(false, store);
  await view.show(<Probe read={product.server.read("record")} />);
  expect(product.server.asked).toHaveLength(0);
  await product.comeBack();
  expect(product.server.asked).toHaveLength(1);
});
