import { useState } from "react";
import { useRead, type Read } from "../src/query";

/** The last answer while another is asked for, so that the screen and its focus stay where they are. */
export function useLastAnswer<Value>(read: Read<Value>): Value | undefined {
  const { state } = useRead(read);
  const [last, setLast] = useState<Value>();
  const value = state.status === "ready" ? state.value : undefined;
  if (value !== undefined && value !== last) setLast(() => value);
  return value ?? last;
}
