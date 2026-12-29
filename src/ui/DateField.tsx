import { TextField, type TextFieldProps } from "./TextField.js";

export interface DateFieldProps extends Omit<TextFieldProps, "type" | "value" | "defaultValue" | "min" | "max"> {
  /** `YYYY-MM-DD`, or `""` for none. */
  readonly value?: string;
  readonly defaultValue?: string;
  readonly min?: string;
  readonly max?: string;
}

/** A day on the native date input. Its value is the text `YYYY-MM-DD`: no `Date`, so no time zone moves it. */
export function DateField(props: Readonly<DateFieldProps>) {
  return <TextField {...props} type="date" />;
}
