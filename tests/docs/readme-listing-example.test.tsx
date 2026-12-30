// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NoticeCenter } from "../../src/core";
import { QueryStore, QueryStoreProvider } from "../../src/query";
import { NoticeRegion } from "../../src/ui";
import { Documentation } from "../support/documentation";
import { JsdomDialog } from "../support/jsdom-dialog";
import { PartsListing, type PartsPage } from "./readme-listing-example";

beforeAll(() => JsdomDialog.install());
afterEach(cleanup);

const PAGE: PartsPage = {
  parts: [
    { id: "a", name: "Axle", stock: 4 },
    { id: "b", name: "Bolt", stock: 0 },
  ],
  materials: [{ key: "steel", label: "Steel", count: 2 }],
};

describe("the documented listing screen", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-listing-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-listing-example.tsx"), "utf8"),
    );
  });

  it("filters, reserves what is checked, says so and keeps the focus in the listing when the part is gone", async () => {
    const reserve = vi.fn(async () => undefined);
    const partsOf = vi.fn((material: string | null) => ({
      key: ["parts", material],
      load: async () => (reserve.mock.calls.length === 0 ? PAGE : { ...PAGE, parts: [] }),
    }));
    const notices = new NoticeCenter();
    render(
      <QueryStoreProvider store={new QueryStore()}>
        <PartsListing partsOf={partsOf} reserve={reserve} notices={notices} />
        <NoticeRegion center={notices} />
      </QueryStoreProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Steel 2" }));
    expect(await screen.findByRole("button", { name: "Remove Steel" })).toBeTruthy();

    const box = screen.getByRole("checkbox", { name: "Select Axle" });
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Reserve" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, reserve" })));

    expect(reserve).toHaveBeenCalledExactlyOnceWith(["a"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByText("Parts reserved")).not.toEqual([]);
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Select Axle" })).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Parts to reserve" }));
  });
});
