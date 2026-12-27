import { describe, expect, it } from "vitest";
import { TimeAxisFormat } from "../../../src/charts/time-axis-format";

const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;
const AT = new Date("2026-12-01T13:05:09.250Z");

describe("TimeAxisFormat", () => {
  it.each([
    [5 * SECOND, "13:05:09,2"],
    [60 * SECOND, "13:05:09"],
    [6 * HOUR, "13:05"],
    [3 * DAY, "1 dic, 13:05"],
    [60 * DAY, "1 dic"],
    [700 * DAY, "dic 2026"],
    [4000 * DAY, "2026"],
  ])("reads a span of %i ms at its grain, in UTC and in Spanish", (span, text) => {
    expect(new TimeAxisFormat(span, "es-ES").format(AT)).toBe(text);
  });

  it("follows the language it is given", () => {
    expect(new TimeAxisFormat(60 * DAY, "en-US").format(AT)).toBe("Dec 1");
  });
});
