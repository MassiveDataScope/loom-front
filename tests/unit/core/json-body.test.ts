import { describe, expect, it } from "vitest";
import { JsonBody } from "../../../src/core/json-body";

describe("JsonBody", () => {
  it("reads typed values from an object", () => {
    const body = JsonBody.from({ code: "not_found", committed: true, id: 42, detail: { a: 1 }, list: [1, 2] });

    expect(body.text("code")).toBe("not_found");
    expect(body.boolean("committed")).toBe(true);
    expect(body.stringOrNumber("id")).toBe(42);
    expect(body.object("detail").stringOrNumber("a")).toBe(1);
    expect(body.array("list")).toEqual([1, 2]);
  });

  it("answers undefined or empty for missing keys and unexpected types, never throwing", () => {
    const body = JsonBody.from({ code: 7, message: "", committed: "yes", id: { nested: true }, list: "x" });

    expect(body.text("code")).toBeUndefined();
    expect(body.text("message")).toBeUndefined();
    expect(body.text("absent")).toBeUndefined();
    expect(body.boolean("committed")).toBeUndefined();
    expect(body.stringOrNumber("id")).toBeUndefined();
    expect(body.array("list")).toEqual([]);
    expect(body.object("absent").text("anything")).toBeUndefined();
  });

  it.each([null, undefined, "text", 3, ["array"], true])("treats %j as an empty object", (value) => {
    const body = JsonBody.from(value);
    expect(body.text("code")).toBeUndefined();
    expect(body.keys()).toEqual([]);
  });

  it("lists its own keys and hands back a raw value", () => {
    const body = JsonBody.from({ code: "x", query_id: "q-1" });
    expect(body.keys()).toEqual(["code", "query_id"]);
    expect(body.value("query_id")).toBe("q-1");
  });

  it("reads only the non-empty strings of an array, and undefined when there are none", () => {
    const body = JsonBody.from({ missing: ["operator", 7, "", "auditor"], none: [1, ""] });
    expect(body.texts("missing")).toEqual(["operator", "auditor"]);
    expect(body.texts("none")).toBeUndefined();
    expect(body.texts("absent")).toBeUndefined();
  });

  it("hands back every own entry except the excluded keys and the prototype keys", () => {
    const body = JsonBody.from(JSON.parse('{"code":"x","query_id":"q-1","__proto__":{"admin":true},"constructor":1}'));
    const entries = body.entriesExcept(new Set(["code"]));
    expect(entries).toEqual({ query_id: "q-1" });
    expect(Object.getPrototypeOf(entries)).toBe(Object.prototype);
  });
});
