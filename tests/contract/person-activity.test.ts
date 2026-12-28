import { WebPersonActivity } from "../../src/session/web-person-activity";
import { MemoryPersonActivity } from "../../src/testing/session-time-doubles";
import { describePersonActivityContract } from "../../src/testing/vitest/person-activity.contract";
import { FakeBrowserPage } from "../support/fake-browser-page";

describePersonActivityContract("MemoryPersonActivity", () => {
  const activity = new MemoryPersonActivity();
  return { activity, act: () => activity.act(), leave: () => activity.hide(), comeBack: () => activity.show() };
});

describePersonActivityContract("WebPersonActivity", () => {
  const page = new FakeBrowserPage();
  const become = (state: DocumentVisibilityState) => {
    page.visibilityState = state;
    page.emit("document", "visibilitychange");
  };
  return {
    activity: new WebPersonActivity(page),
    act: () => page.emit("window", "keydown"),
    leave: () => become("hidden"),
    comeBack: () => become("visible"),
  };
});
