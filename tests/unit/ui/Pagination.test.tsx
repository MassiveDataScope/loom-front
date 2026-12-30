import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CursorPagination, Pagination, type PaginationLabels } from "../../../src/ui";

afterEach(cleanup);

const hrefOfPage = (page: number) => `#page-${page}`;
const numbered = (page: number, totalCount: number, labels?: PaginationLabels) => (
  <Pagination
    label="Pages"
    page={page}
    limit={50}
    totalCount={totalCount}
    hasNext={page * 50 < totalCount}
    hrefOf={hrefOfPage}
    labels={labels}
  />
);
const link = (name: string) => screen.getByRole("link", { name });

describe("numbered pages", () => {
  it("says which rows are shown and links to the pages beside", () => {
    render(numbered(2, 120));
    const nav = screen.getByRole("navigation", { name: "Pages" });
    expect(within(nav).getByText("51–100 of 120")).toBeTruthy();
    expect(link("Previous").getAttribute("href")).toBe("#page-1");
    expect(link("Next").getAttribute("href")).toBe("#page-3");
  });

  it.each([
    [1, "Previous", "1–50 of 120"],
    [3, "Next", "101–120 of 120"],
  ])("on page %i keeps %s in place, disabled and leading nowhere", (page, name, range) => {
    render(numbered(page, 120));
    expect(screen.getByText(range)).toBeTruthy();
    expect(link(name).getAttribute("aria-disabled")).toBe("true");
    expect(link(name).hasAttribute("href")).toBe(false);
    expect(link(name).tabIndex).toBe(0);
  });

  it("keeps the focus on the control that reaches an end", () => {
    const view = render(numbered(2, 120));
    const next = link("Next");
    next.focus();
    view.rerender(numbered(3, 120));
    expect(link("Next")).toBe(next);
    expect(document.activeElement).toBe(next);
  });

  it("calls with the page, and not from a disabled button", () => {
    const onGo = vi.fn();
    render(<Pagination label="Pages" page={1} limit={50} totalCount={120} hasNext onChoose={onGo} />);
    const previous = screen.getByRole("button", { name: "Previous" });
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(previous.hasAttribute("disabled")).toBe(false);
    fireEvent.click(previous);
    expect(onGo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onGo).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("keeps its other words when the host gives only one", () => {
    render(
      <Pagination
        label="Pages"
        page={2}
        limit={50}
        totalCount={120}
        hasNext
        hrefOf={hrefOfPage}
        labels={{ next: "Siguiente" }}
      />,
    );
    expect(link("Siguiente")).toBeTruthy();
    expect(link("Previous")).toBeTruthy();
    expect(screen.getByText("51–100 of 120")).toBeTruthy();
  });

  it("keeps the other word of the pages by cursor when the host gives only one", () => {
    render(
      <CursorPagination
        label="Pages"
        isFirstPage={false}
        nextCursor="c"
        onChoose={vi.fn()}
        labels={{ first: "Inicio" }}
      />,
    );
    expect(screen.getByRole("button", { name: "Inicio" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" })).toBeTruthy();
  });

  it("shows only the count when there is one page", () => {
    render(numbered(1, 30));
    expect(screen.getByText("1–30 of 30")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("past the end shows no range and goes back to the last page there is", () => {
    render(numbered(9, 120));
    expect(screen.queryByText(/of 120/)).toBeNull();
    expect(link("Previous").getAttribute("href")).toBe("#page-3");
    expect(link("Next").getAttribute("aria-disabled")).toBe("true");
  });

  it("draws nothing with nothing to count", () => {
    const view = render(numbered(1, 0));
    expect(view.container.firstChild).toBeNull();
  });

  it("takes the host's words and numbers", () => {
    render(
      numbered(2, 120, {
        previous: "Antes",
        next: "Después",
        range: (first, last, total) => `${first} a ${last}, ${total}`,
      }),
    );
    expect(screen.getByText("51 a 100, 120")).toBeTruthy();
    expect(link("Antes")).toBeTruthy();
    expect(link("Después")).toBeTruthy();
  });
});

const hrefOfCursor = (cursor: number | null) => `#after-${cursor}`;

describe("pages by cursor", () => {
  it("links to the first page and to what follows", () => {
    render(<CursorPagination label="Entries" isFirstPage={false} nextCursor={7} hrefOf={hrefOfCursor} />);
    expect(screen.getByRole("navigation", { name: "Entries" })).toBeTruthy();
    expect(link("First page").getAttribute("href")).toBe("#after-null");
    expect(link("Next").getAttribute("href")).toBe("#after-7");
  });

  it.each([
    ["First page", true, 7],
    ["Next", false, null],
  ])("keeps %s in place but disabled when it leads nowhere", (name, isFirstPage, nextCursor) => {
    const onGo = vi.fn();
    render(<CursorPagination label="Entries" isFirstPage={isFirstPage} nextCursor={nextCursor} onChoose={onGo} />);
    const button = screen.getByRole("button", { name });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(onGo).not.toHaveBeenCalled();
  });

  it("calls with the cursor, or with none for the first page", () => {
    const onGo = vi.fn();
    render(<CursorPagination label="Entries" isFirstPage={false} nextCursor={0} onChoose={onGo} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onGo).toHaveBeenLastCalledWith(0);
    fireEvent.click(screen.getByRole("button", { name: "First page" }));
    expect(onGo).toHaveBeenLastCalledWith(null);
  });

  it("draws nothing when one page holds everything", () => {
    const view = render(<CursorPagination label="Entries" isFirstPage nextCursor={null} onChoose={() => undefined} />);
    expect(view.container.firstChild).toBeNull();
  });
});
