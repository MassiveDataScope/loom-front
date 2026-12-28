import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

/** Collects garbage on demand, to prove that nothing in flight depends on an object nobody holds. */
export class Garbage {
  private static readonly run: () => void = (() => {
    setFlagsFromString("--expose_gc");
    return runInNewContext("gc") as () => void;
  })();

  /** Several rounds, with a turn of the event loop between them: weak references are cleared between turns. */
  static async collect(): Promise<void> {
    for (let round = 0; round < 3; round += 1) {
      Garbage.run();
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
  }
}
