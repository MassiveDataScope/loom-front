import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BulkActions, type BulkActionsProps } from "../../../src/ui";

afterEach(cleanup);

const onClear = vi.fn();

function Bar({ count, labels }: Pick<BulkActionsProps, "count" | "labels">) {
  return (
    <BulkActions count={count} labels={labels} onClear={onClear}>
      <button type="button">Reserve</button>
    </BulkActions>
  );
}

function Emptied() {
  const [count, setCount] = useState(2);
  return (
    <BulkActions count={count} onClear={() => setCount(0)}>
      <button type="button" onClick={() => setCount(0)}>
        Reserve
      </button>
    </BulkActions>
  );
}

/** What a test reads of the bar on screen. */
class Shown {
  static get group(): HTMLElement {
    return screen.getByRole("group", { name: "Selected rows" });
  }

  static inertAround(name: string): Element | null {
    return screen.getByText(name).closest("[inert]");
  }
}

describe("the bar of bulk actions", () => {
  it("says how many are selected in a region that was there before", () => {
    const view = render(<Bar count={0} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("0 selected");

    view.rerender(<Bar count={3} />);

    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toBe("3 selected");
    expect(Shown.group.contains(status)).toBe(true);
  });

  it("keeps its actions out of reach with nothing selected", () => {
    const view = render(<Bar count={0} />);
    expect(Shown.inertAround("Reserve")).not.toBeNull();
    expect(Shown.inertAround("Clear selection")).not.toBeNull();

    view.rerender(<Bar count={1} />);

    expect(Shown.inertAround("Reserve")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it.each(["Reserve", "Clear selection"])("takes the focus from %s when the count reaches 0", (name) => {
    render(<Emptied />);
    const button = screen.getByRole("button", { name });
    button.focus();

    fireEvent.click(button);

    expect(document.activeElement).toBe(Shown.group);
  });

  it("leaves a focus that is somewhere else", () => {
    const view = render(
      <>
        <input aria-label="Search" />
        <Bar count={2} />
      </>,
    );
    screen.getByRole("textbox").focus();

    view.rerender(
      <>
        <input aria-label="Search" />
        <Bar count={0} />
      </>,
    );

    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("marks itself only while something is checked, and clears quietly", () => {
    const view = render(<Bar count={0} />);
    expect(Shown.group.dataset.active).toBeUndefined();

    view.rerender(<Bar count={1} />);

    expect(Shown.group.dataset.active).toBe("true");
    expect(screen.getByRole("button", { name: "Clear selection" }).dataset.variant).toBe("quiet");
  });

  it("takes the host's words", () => {
    render(<Bar count={2} labels={{ group: "Elegidas", count: (n) => `${n} elegidas`, clear: "Quitar" }} />);
    expect(screen.getByRole("group", { name: "Elegidas" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 elegidas");
    expect(screen.getByRole("button", { name: "Quitar" })).toBeTruthy();
  });
});
