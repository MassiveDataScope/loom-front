// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryStore, QueryStoreProvider } from "../../src/query";
import { Documentation } from "../support/documentation";
import { PassengerUpload } from "./readme-upload-example";

afterEach(cleanup);

describe("the documented upload example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-upload-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-upload-example.tsx"), "utf8"),
    );
  });

  it("sends its fields as FormData once, and empties the form when done", async () => {
    const asked: { body: FormData; accept(): void }[] = [];
    const upload = vi.fn((body: FormData) => new Promise<void>((accept) => asked.push({ body, accept })));
    render(
      <QueryStoreProvider store={new QueryStore()}>
        <PassengerUpload upload={upload} />
      </QueryStoreProvider>,
    );
    const notes = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Notes" });
    fireEvent.change(notes, { target: { value: "Two prams" } });
    const send = screen.getByRole("button", { name: "Upload" });

    fireEvent.click(send);
    await act(async () => fireEvent.click(send));
    expect(send.getAttribute("aria-disabled")).toBe("true");
    await act(async () => asked[0]?.accept());

    expect(upload).toHaveBeenCalledOnce();
    expect(asked[0]?.body.get("notes")).toBe("Two prams");
    expect([...(asked[0]?.body.keys() ?? [])]).toEqual(["list", "weight", "notes"]);
    expect(notes.value).toBe("");
  });
});
