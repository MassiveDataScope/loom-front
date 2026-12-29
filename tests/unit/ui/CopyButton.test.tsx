import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "../../../src/ui";
import { Held } from "../../support/held";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = () => screen.getByRole("button");
const announced = () => screen.getByRole("status").textContent;
const press = () => act(async () => void fireEvent.click(button()));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const settle = (finish: () => void) => act(async () => finish());
const succeed = async () => undefined;

/** A copy that ends when the test says. */
function heldCopy() {
  const calls: Held<void>[] = [];
  const copy = vi.fn(() => {
    const call = new Held<void>();
    calls.push(call);
    return call.promise;
  });
  return { copy, calls };
}

describe("CopyButton", () => {
  it("copies its text and says so, to the eye and to a screen reader", async () => {
    const copy = vi.fn(succeed);
    render(<CopyButton text="abc-1" label="Copy id" copy={copy} />, { wrapper: StrictMode });
    expect(announced()).toBe("");

    await press();

    expect(copy).toHaveBeenCalledExactlyOnceWith("abc-1");
    expect(button().textContent).toBe("Copied");
    expect(announced()).toBe("Copied");
  });

  it("goes back to its own words after two seconds", async () => {
    render(<CopyButton text="abc-1" label="Copy id" copy={succeed} />);
    await press();

    await wait(1999);
    expect(button().textContent).toBe("Copied");
    await wait(1);
    expect(button().textContent).toBe("Copy id");
    expect(announced()).toBe("");
  });

  it("uses the browser's clipboard unless given another", async () => {
    const writeText = vi.fn(succeed);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CopyButton text="abc-1" label="Copy id" />);

    await press();

    expect(writeText).toHaveBeenCalledExactlyOnceWith("abc-1");
    expect(button().textContent).toBe("Copied");
  });

  it.each([
    ["the copy is refused", () => Promise.reject(new Error("denied"))],
    [
      "the copy throws at once",
      (): Promise<void> => {
        throw new Error("broken");
      },
    ],
    ["there is no clipboard", undefined],
  ])("says it could not copy when %s", async (_why, copy) => {
    vi.stubGlobal("navigator", {});
    render(<CopyButton text="abc-1" label="Copy id" copy={copy} />);

    await press();

    expect(button().textContent).toBe("Could not copy");
    expect(announced()).toBe("Could not copy");
    await wait(2000);
    expect(button().textContent).toBe("Copy id");
  });

  it("says nothing until the copy ends", async () => {
    const { copy } = heldCopy();
    render(<CopyButton text="abc-1" label="Copy id" copy={copy} />);

    await press();

    expect(button().textContent).toBe("Copy id");
    expect(announced()).toBe("");
  });

  it("takes the product's words and a fuller name, which gives way to the outcome", async () => {
    render(
      <CopyButton
        text="abc-1"
        label="Copiar"
        name="Copiar el identificador"
        labels={{ copied: "Copiado" }}
        copy={succeed}
      />,
    );
    expect(screen.getByRole("button", { name: "Copiar el identificador" })).toBeTruthy();

    await press();

    expect(screen.getByRole("button", { name: "Copiado" })).toBeTruthy();
  });

  it("passes its description on to its button", () => {
    render(<CopyButton text="abc-1" label="Copy id" aria-describedby="why" />);

    expect(button().getAttribute("aria-describedby")).toBe("why");
  });

  it("drops what it said about a text that is no longer the one to copy", async () => {
    const view = render(<CopyButton text="abc-1" label="Copy id" copy={succeed} />);
    await press();

    view.rerender(<CopyButton text="abc-2" label="Copy id" copy={succeed} />);
    expect(button().textContent).toBe("Copy id");
    expect(announced()).toBe("");
    view.rerender(<CopyButton text="abc-1" label="Copy id" copy={succeed} />);
    expect(button().textContent).toBe("Copy id");
  });

  it("ignores the late answer for a text that has changed", async () => {
    const { copy, calls } = heldCopy();
    const view = render(<CopyButton text="abc-1" label="Copy id" copy={copy} />);
    await press();

    view.rerender(<CopyButton text="abc-2" label="Copy id" copy={copy} />);
    await settle(() => calls[0]!.resolve(undefined));

    expect(button().textContent).toBe("Copy id");
  });

  it("ignores the late answer of an earlier press", async () => {
    const { copy, calls } = heldCopy();
    render(<CopyButton text="abc-1" label="Copy id" copy={copy} />);
    await press();
    await press();

    await settle(() => calls[1]!.reject(new Error("denied")));
    await settle(() => calls[0]!.resolve(undefined));

    expect(button().textContent).toBe("Could not copy");
  });

  it("gives a second press its own two seconds", async () => {
    render(<CopyButton text="abc-1" label="Copy id" copy={succeed} />);
    await press();
    await wait(1500);
    await press();

    await wait(1500);

    expect(button().textContent).toBe("Copied");
  });

  it("leaves no timer behind when it goes", async () => {
    const view = render(<CopyButton text="abc-1" label="Copy id" copy={succeed} />);
    await press();

    view.unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts none when it goes before the copy ends", async () => {
    const { copy, calls } = heldCopy();
    const view = render(<CopyButton text="abc-1" label="Copy id" copy={copy} />);
    await press();

    view.unmount();
    await settle(() => calls[0]!.resolve(undefined));

    expect(vi.getTimerCount()).toBe(0);
  });
});
