import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilterTags, type FilterTag } from "../../../src/ui";

afterEach(cleanup);

const TAGS: readonly FilterTag[] = [
  { key: "a", name: "Alpha", mark: "•" },
  { key: "b", name: "Beta", isIdle: true },
  { key: "c", name: "Gamma" },
];

function Removable({ initial = TAGS }: { readonly initial?: readonly FilterTag[] }) {
  const [tags, setTags] = useState(initial);
  return (
    <StrictMode>
      <FilterTags label="Filters" tags={tags} onChoose={(key) => setTags(tags.filter((tag) => tag.key !== key))} />
      <button type="button">Elsewhere</button>
    </StrictMode>
  );
}

const remover = (name: string) => screen.getByRole("button", { name: `Remove ${name}` });
function remove(name: string): void {
  remover(name).focus();
  fireEvent.click(remover(name));
}

describe("filter tags", () => {
  it("names each control after what it removes, inside a named group", () => {
    render(<FilterTags label="Filters" tags={TAGS} hrefOf={(key) => `#without-${key}`} />);
    expect(screen.getByRole("group", { name: "Filters" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Remove Alpha" }).getAttribute("href")).toBe("#without-a");
    expect(screen.getByText("•").getAttribute("aria-hidden")).toBe("true");
  });

  it("says in words that a tag does not filter", () => {
    render(<Removable />);
    expect(screen.getByRole("button", { name: "Remove Beta", description: "Not filtering" })).toBeTruthy();
    expect(screen.getByText("Not filtering")).toBeTruthy();
    expect(remover("Alpha").hasAttribute("aria-describedby")).toBe(false);
    // Beside the control, not inside: what a control shows has to be part of its name (WCAG 2.5.3).
    expect(remover("Beta").textContent).not.toContain("Not filtering");
  });

  it("takes the host's words", () => {
    const labels = { remove: (name: string) => `Quitar ${name}`, idle: "No filtra" };
    render(<FilterTags label="Filtros" tags={TAGS} labels={labels} onChoose={() => undefined} />);
    expect(screen.getByRole("button", { name: "Quitar Beta", description: "No filtra" })).toBeTruthy();
  });

  it("keeps its other words when the host gives only one", () => {
    render(<FilterTags label="Filters" tags={TAGS} labels={{ idle: "No filtra" }} onChoose={() => undefined} />);
    expect(screen.getByRole("button", { name: "Remove Beta", description: "No filtra" })).toBeTruthy();
  });

  it("calls with the tag's key", () => {
    const onRemove = vi.fn();
    render(<FilterTags label="Filters" tags={TAGS} onChoose={onRemove} />);
    fireEvent.click(remover("Gamma"));
    expect(onRemove).toHaveBeenCalledExactlyOnceWith("c");
  });

  it.each([
    ["the next one", "Alpha", "Beta"],
    ["the previous one when it was the last", "Gamma", "Beta"],
  ])("moves the focus to %s", (_case, removed, focused) => {
    render(<Removable />);
    remove(removed);
    expect(document.activeElement).toBe(remover(focused));
  });

  it("moves the focus to the group after the only tag, and draws nothing once it leaves", () => {
    render(<Removable initial={TAGS.slice(0, 1)} />);
    remove("Alpha");
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Filters" }));
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("does not take the focus back from somewhere else", () => {
    const view = render(<FilterTags label="Filters" tags={TAGS} onChoose={() => undefined} />);
    remove("Alpha");
    remover("Gamma").focus();
    view.rerender(<FilterTags label="Filters" tags={TAGS.slice(1)} onChoose={() => undefined} />);
    expect(document.activeElement).toBe(remover("Gamma"));
  });

  it("moves no focus when the host drops a tag on its own", () => {
    const view = render(<FilterTags label="Filters" tags={TAGS} onChoose={() => undefined} />);
    view.rerender(<FilterTags label="Filters" tags={TAGS.slice(1)} onChoose={() => undefined} />);
    expect(document.activeElement).toBe(document.body);
  });

  it("draws nothing without tags", () => {
    const view = render(<FilterTags label="Filters" tags={[]} onChoose={() => undefined} />);
    expect(view.container.firstChild).toBeNull();
  });
});
