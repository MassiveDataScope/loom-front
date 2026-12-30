// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { SubmitEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, ButtonLink, EmptyState, Icon, Panel, Progress, StatusBar, TypeBadge } from "../../../src/ui";

afterEach(cleanup);

describe("Button", () => {
  it("is a real button that never submits by accident and reacts to activation", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Run</Button>);
    const button = screen.getByRole("button", { name: "Run" });
    expect(button.getAttribute("type")).toBe("button");
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not activate while disabled", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick} variant="danger">
        Cancel
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("a quiet button", () => {
  it("is a variant of the button and of the link alike", () => {
    render(
      <>
        <Button variant="quiet">Discard</Button>
        <ButtonLink href="/x" variant="quiet">
          Back
        </ButtonLink>
      </>,
    );

    expect(screen.getByRole("button", { name: "Discard" }).dataset.variant).toBe("quiet");
    expect(screen.getByRole("link", { name: "Back" }).dataset.variant).toBe("quiet");
  });
});

describe("a busy Button", () => {
  it("marks itself busy for its ring, which the host's own aria-disabled does not", () => {
    render(
      <>
        <Button isBusy>Send</Button>
        <Button aria-disabled>Sign out</Button>
      </>,
    );

    expect(screen.getByRole("button", { name: "Send" }).dataset.busy).toBe("true");
    expect(screen.getByRole("button", { name: "Sign out" }).dataset.busy).toBeUndefined();
  });

  it("keeps the focus, says it cannot be used and ignores the press", () => {
    const onClick = vi.fn();
    render(
      <Button isBusy onClick={onClick}>
        Send
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Send" });
    button.focus();

    fireEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it("does not submit its form, neither pressed nor by Enter's click on the default button", () => {
    const onSubmit = vi.fn((event: SubmitEvent<HTMLFormElement>) => event.preventDefault());
    render(
      <form aria-label="Order" onSubmit={onSubmit}>
        <Button type="submit" isBusy>
          Send
        </Button>
      </form>,
    );

    const wasNotCancelled = fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(wasNotCancelled).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("stays disabled when it is also disabled", () => {
    render(
      <Button disabled isBusy>
        Send
      </Button>,
    );

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled).toBe(true);
  });

  it("leaves the press and the host's own aria-disabled alone while it is not busy", () => {
    const onClick = vi.fn();
    render(
      <Button isBusy={false} aria-disabled onClick={onClick}>
        Send
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Send" });

    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledOnce();
    expect(button.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("ButtonLink", () => {
  it("is a real link to its destination, so Cmd+click and copy link work", () => {
    render(<ButtonLink href="#/join/landing_shop/orders">Join with…</ButtonLink>);
    const link = screen.getByRole("link", { name: "Join with…" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("#/join/landing_shop/orders");
  });

  it("looks like a Button of the same variant, keeping its own classes", () => {
    render(
      <>
        <Button variant="primary">Run</Button>
        <ButtonLink href="#/" variant="primary" className="extra">
          Home
        </ButtonLink>
        <ButtonLink href="#/sql">SQL</ButtonLink>
      </>,
    );
    const button = screen.getByRole("button", { name: "Run" });
    const link = screen.getByRole("link", { name: "Home" });
    expect(link.getAttribute("data-variant")).toBe("primary");
    expect(button.classList.length).toBeGreaterThan(0);
    for (const name of button.classList) expect(link.classList.contains(name)).toBe(true);
    expect(link.classList.contains("extra")).toBe(true);
    expect(screen.getByRole("link", { name: "SQL" }).getAttribute("data-variant")).toBe("secondary");
  });
});

describe("Panel", () => {
  it("is a region named by its heading and hosts actions", () => {
    render(
      <Panel title="Catalog" actions={<Button>Refresh</Button>}>
        <p>content</p>
      </Panel>,
    );
    const region = screen.getByRole("region", { name: "Catalog" });
    expect(within(region).getByRole("heading", { name: "Catalog" })).toBeTruthy();
    expect(within(region).getByRole("button", { name: "Refresh" })).toBeTruthy();
    expect(within(region).getByText("content")).toBeTruthy();
  });

  it("marks itself flush only when asked, so its content can draw the only frame", () => {
    render(
      <>
        <Panel title="Framed">
          <p>a</p>
        </Panel>
        <Panel title="Flush" isFlush>
          <p>b</p>
        </Panel>
      </>,
    );
    expect(screen.getByRole("region", { name: "Framed" }).hasAttribute("data-flush")).toBe(false);
    expect(screen.getByRole("region", { name: "Flush" }).hasAttribute("data-flush")).toBe(true);
  });
});

describe("StatusBar", () => {
  it("announces changes politely and exposes labelled values", () => {
    render(
      <StatusBar
        label="Query status"
        tone="success"
        items={[
          { label: "Rows", value: "1,024" },
          { label: "State", value: "completed" },
        ]}
      />,
    );
    const status = screen.getByRole("status", { name: "Query status" });
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(within(status).getByText("Rows")).toBeTruthy();
    expect(within(status).getByText("1,024")).toBeTruthy();
    expect(status.getAttribute("data-tone")).toBe("success");
  });
});

describe("EmptyState", () => {
  it("shows a title and an explanation", () => {
    render(<EmptyState title="No results yet" description="Run a query to see rows." />);
    expect(screen.getByText("No results yet")).toBeTruthy();
    expect(screen.getByText("Run a query to see rows.")).toBeTruthy();
  });
});

describe("Progress", () => {
  it("is a named, indeterminate progressbar", () => {
    render(<Progress label="Running query" />);
    expect(screen.getByRole("progressbar", { name: "Running query" }).hasAttribute("aria-valuenow")).toBe(false);
  });
});

describe("Icon", () => {
  it("draws the path its consumer gives, decorative, on a 16 by 16 grid", () => {
    const { container } = render(<Icon path="M1 1h2" className="extra" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("focusable")).toBe("false");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 16 16");
    expect(svg?.getAttribute("class")).toContain("extra");
    expect(svg?.querySelector("path")?.getAttribute("d")).toBe("M1 1h2");
  });
});

describe("TypeBadge", () => {
  it("draws its own clock for temporal columns, and a glyph for the rest", () => {
    const { container, rerender } = render(<TypeBadge family="temporal" />);
    expect(container.querySelector("svg path")?.getAttribute("d")).toMatch(/^M/);
    rerender(<TypeBadge family="integer" />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.textContent).toBe("#");
  });
});
