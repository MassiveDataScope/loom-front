import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryEventStream, MemorySystemNotifier } from "../../src/testing";
import { EventChannel } from "../../src/live";
import { Documentation } from "../support/documentation";
import { announceJobs, AllowNotifications, notices } from "./readme-server-notices-example";
import { NoticeRegion } from "../../src/ui";

afterEach(cleanup);

describe("the documented server notices example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-server-notices-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-server-notices-example.tsx"), "utf8"),
    );
  });

  it("raises one notice for a job told twice, and none for other events", async () => {
    const server = new MemoryEventStream();
    const channel = new EventChannel({ open: server.open });
    const system = new MemorySystemNotifier({ permission: "granted" });
    const announcer = announceJobs(channel, system);
    render(<NoticeRegion center={notices} />);
    channel.connect();
    await vi.waitFor(() => expect(channel.getSnapshot().state).toBe("open"));

    const data = JSON.stringify({ id: "42", name: "Payroll" });
    await act(async () => {
      server.emit({ type: "job.started", data });
      server.emit({ type: "job.finished", data });
      server.emit({ type: "job.finished", data });
    });

    await vi.waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
    expect(screen.getByRole("listitem").textContent).toContain("Payroll has finished");
    expect(system.shown.map((notice) => notice.text)).toEqual(["A job has finished"]);
    announcer.dispose();
    channel.close();
  });

  it("asks for permission only when pressed", async () => {
    const system = new MemorySystemNotifier();
    render(<AllowNotifications system={system} />);
    expect(system.permission).toBe("default");
    fireEvent.click(screen.getByRole("button", { name: "Notify me outside this page" }));
    await vi.waitFor(() => expect(system.permission).toBe("granted"));
  });
});
