import { MemorySystemNotifier, type MemorySystemNotifierOptions } from "../../../src/testing/live-doubles";
import { describeSystemNotifierContract } from "../../../src/testing/vitest/system-notifier.contract";
import type { SystemNotice, SystemPermission } from "../../../src/live/system-notifier";

/** Says `default` until it has been asked, whatever permission it has. */
class SaysDefaultNotifier extends MemorySystemNotifier {
  private isAsked = false;

  override get permission(): SystemPermission {
    return this.isAsked ? super.permission : "default";
  }

  override requestPermission(): Promise<SystemPermission> {
    this.isAsked = true;
    return super.requestPermission();
  }
}

/** Goes on saying the permission it started with after the person has answered. */
class StalePermissionNotifier extends MemorySystemNotifier {
  private readonly first: SystemPermission;

  constructor(options: MemorySystemNotifierOptions) {
    super(options);
    this.first = options.permission ?? "default";
  }

  override get permission(): SystemPermission {
    return this.first;
  }
}

/** Asks a person who had denied it, who gives in. */
class AsksAgainNotifier extends MemorySystemNotifier {
  override requestPermission(): Promise<SystemPermission> {
    return this.permission === "denied" ? Promise.resolve("granted") : super.requestPermission();
  }
}

/** Shows without having been granted. */
class UngrantedShowNotifier extends MemorySystemNotifier {
  override show(notice: SystemNotice): void {
    if (this.permission !== "unavailable" && this.isPageHidden) this.keep(notice);
  }
}

/** Shows while the person is looking at the page. */
class VisiblePageNotifier extends MemorySystemNotifier {
  override show(notice: SystemNotice): void {
    if (this.permission === "granted") this.keep(notice);
  }
}

/** Changes the tag it is given. */
class RenamedTagNotifier extends MemorySystemNotifier {
  override show({ tag, text }: SystemNotice): void {
    super.show(tag === undefined ? { text } : { tag: `page-${tag}`, text });
  }
}

/** Piles up notices of the same tag. */
class PilingNotifier extends MemorySystemNotifier {
  protected override keep(notice: SystemNotice): void {
    this.notices = [...this.notices, notice];
  }
}

/** Treats all the notices without a tag as the same matter. */
class SharedTagNotifier extends MemorySystemNotifier {
  protected override keep(notice: SystemNotice): void {
    this.notices = [...this.notices.filter((shown) => shown.tag !== notice.tag), notice];
  }
}

/** Throws when the browser cannot notify. */
class ThrowsUnavailableNotifier extends MemorySystemNotifier {
  override show(notice: SystemNotice): void {
    if (this.permission === "unavailable") throw new Error("No notifications here.");
    super.show(notice);
  }
}

for (const Variant of [
  SaysDefaultNotifier,
  StalePermissionNotifier,
  AsksAgainNotifier,
  UngrantedShowNotifier,
  VisiblePageNotifier,
  RenamedTagNotifier,
  PilingNotifier,
  SharedTagNotifier,
  ThrowsUnavailableNotifier,
])
  describeSystemNotifierContract(Variant.name, (scenario) => {
    const notifier = new Variant(scenario);
    return { notifier, shown: () => notifier.shown };
  });
