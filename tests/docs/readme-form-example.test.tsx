import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/core";
import { QueryStore, QueryStoreProvider } from "../../src/query";
import { DescribedText } from "../support/described-text";
import { JsdomDialog } from "../support/jsdom-dialog";
import { BikeActions } from "./readme-form-example";

const ROOT = join(import.meta.dirname, "..", "..");

beforeAll(() => JsdomDialog.install());

afterEach(cleanup);

describe("the README form example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block = /<!-- readme-form-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-form-example:end -->/.exec(
      readme,
    )?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-form-example.tsx"), "utf8"));
  });

  it("shows what the server refused of a new name, field or no field", async () => {
    const rename = vi.fn(async () => {
      throw Refusal.of(["name", "Already taken"], ["owner", "Has no licence"]);
    });
    Example.render({ rename });
    const name = screen.getByRole("textbox", { name: "Name" });

    fireEvent.change(name, { target: { value: "Roadster" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect((await screen.findByRole("alert")).textContent).toContain("owner Has no licence");
    expect(rename).toHaveBeenCalledWith("Roadster");
    expect(DescribedText.of(name)).toBe("Already taken");
    expect(document.activeElement).toBe(name);
  });

  it("keeps the confirmation open and busy while pending, with its errors if refused, and closes once done", async () => {
    const asked: { accept(): void; refuse(error: ApiError): void }[] = [];
    Example.render({
      retire: () => new Promise((accept, refuse) => asked.push({ accept, refuse })),
    });
    fireEvent.click(screen.getByRole("button", { name: "Retire" }));
    const confirm = () => screen.getByRole("button", { name: "Yes, retire it" });

    fireEvent.click(confirm());
    expect(confirm().getAttribute("aria-disabled")).toBe("true");

    await act(async () => asked[0]?.refuse(Refusal.of(["reason", "Required"])));
    expect(DescribedText.of(screen.getByRole("textbox", { name: "Reason" }))).toBe("Required");
    expect(confirm().hasAttribute("aria-disabled")).toBe(false);

    await act(async () => fireEvent.click(confirm()));
    await act(async () => asked[1]?.accept());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says in the confirmation a failure that names no field", async () => {
    Example.render({
      retire: async () => {
        throw ApiError.fromLoomBody(500, { detail: { code: "broken", message: "It broke" } });
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Retire" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, retire it" }));

    expect((await screen.findByRole("alert")).textContent).toContain("It broke");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

/** A 422 with violations, as loom answers it. */
class Refusal {
  static of(...violations: [field: string, message: string][]): ApiError {
    const detail = {
      code: "invalid",
      message: "Refused",
      violations: violations.map(([field, message]) => ({ field, message })),
    };
    return ApiError.fromLoomBody(422, { detail });
  }
}

/** The example with a server that accepts whatever a test does not say otherwise. */
class Example {
  static render({
    rename = async () => undefined,
    retire = async () => undefined,
  }: Partial<ComponentProps<typeof BikeActions>>): void {
    render(
      <QueryStoreProvider store={new QueryStore()}>
        <BikeActions rename={rename} retire={retire} />
      </QueryStoreProvider>,
    );
  }
}
