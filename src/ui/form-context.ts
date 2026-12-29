import { createContext } from "react";
import type { Violation } from "../core/index.js";

/** What a `Form` shares with the fields inside it. */
export interface FormContext {
  readonly violations: readonly Violation[];
  /** Says a field of this name is on screen. @returns how to say it is gone. */
  register(name: string): () => void;
}

/** `null` outside a `Form`, where a field shows only its own `error`. */
export const FormFieldsContext = createContext<FormContext | null>(null);
