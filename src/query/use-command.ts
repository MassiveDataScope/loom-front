import { useState, useSyncExternalStore } from "react";
import { Command, type CommandOptions, type CommandState } from "./command.js";
import { useQueryStore } from "./query-context.js";

export interface CommandResult<Input, Output> {
  readonly state: CommandState<Output>;
  readonly send: (input: Input) => void;
  readonly reset: () => void;
}

/** A change asked of the server, see `Command`. Unmounting does not cancel it, and its refreshes are still done. */
export function useCommand<Input, Output>(options: CommandOptions<Input, Output>): CommandResult<Input, Output> {
  const store = useQueryStore();
  const [held, setHeld] = useState(() => new Command<Input, Output>(store));
  // Another store takes another command: the earlier one finishes on its own, unseen.
  const command = held.store === store ? held : new Command<Input, Output>(store);
  if (command !== held) setHeld(command);
  const state = useSyncExternalStore(command.subscribe, command.getState, command.getState);
  return { state, send: (input) => void command.send(input, options), reset: command.reset };
}
