import { useState } from "react";

/** The same reference for as long as the value reads the same, so a prop written inline does not count as a change. */
export function useByValue<Value>(value: Value): Value {
  const [held, setHeld] = useState(value);
  if (JSON.stringify(held) === JSON.stringify(value)) return held;
  setHeld(() => value);
  return value;
}
