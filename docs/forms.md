# Forms and dates

Use this to draw form controls and to show what the server refused. Import `Form`, `TextField`, `SelectField`, `CheckboxField`, `RadioField`, `DateField`, `PeriodField` and `ConfirmDialog` from `@massivedatascope/loom-front/ui`.

See it in the playground: run `npm run playground` and open `#forms`.

`ui` draws native controls with their label, hint and errors, and places what the server refused. It keeps no values,
no schema and no form state: the value of each control is yours.

<!-- readme-form-example:start -->

```tsx
import { useCommand } from "@massivedatascope/loom-front/query";
import { Button, ConfirmDialog, ErrorNotice, Form, TextField } from "@massivedatascope/loom-front/ui";
import { useState } from "react";

interface BikeActionsProps {
  rename(name: string): Promise<void>;
  retire(reason: string): Promise<void>;
}

export function BikeActions({ rename, retire }: BikeActionsProps) {
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [isAsked, setIsAsked] = useState(false);
  const renaming = useCommand({ send: rename, refreshes: [["bikes"]] });
  const retiring = useCommand({ send: retire, refreshes: [["bikes"]] });
  const refused = renaming.state.status === "failed" ? renaming.state.error : undefined;
  const failure = retiring.state.status === "failed" ? retiring.state.error : undefined;
  return (
    <>
      <Form violations={refused?.violations} onSubmit={() => renaming.send(name)}>
        <TextField name="name" label="Name" value={name} onChange={(event) => setName(event.target.value)} />
        <Button type="submit" variant="primary">
          Rename
        </Button>
        {refused && refused.violations.length === 0 ? <ErrorNotice error={refused} /> : null}
      </Form>
      <Button
        variant="danger"
        onClick={() => {
          retiring.reset();
          setIsAsked(true);
        }}
      >
        Retire
      </Button>
      <ConfirmDialog
        isOpen={isAsked && retiring.state.status !== "done"}
        title="Retire this bike?"
        confirmLabel="Yes, retire it"
        isDangerous
        isBusy={retiring.state.status === "sending"}
        violations={failure?.violations}
        onConfirm={() => retiring.send(reason)}
        onCancel={() => setIsAsked(false)}
      >
        <TextField name="reason" label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} />
        {failure && failure.violations.length === 0 ? <ErrorNotice error={failure} /> : null}
      </ConfirmDialog>
    </>
  );
}
```

<!-- readme-form-example:end -->

- `TextField`, `SelectField`, `CheckboxField`, `RadioField` and `DateField` take a `name`, a `label`, and optionally a
  `hint`, an `error` of your own and `isLabelHidden`; the rest goes to the native control.
- A violation is shown beside the field on screen whose `name` is its `field`, so give each field of a form its own. The others are listed at the top of the
  form, so none is lost, also with fields that come and go.
- When a new list of violations arrives, by identity, the focus goes to the first wrong field of the page, or else to
  that list. Pass the same array for as long as it is the same answer, as `ApiError.violations` is.
- A date is the text `YYYY-MM-DD`, never a `Date`, so no time zone moves it. `PeriodField` holds `{ from, to }`, each
  end limiting the other; a start typed after the end is warned of, not corrected.
- `ConfirmDialog` opens on its first field, or else on the action that loses nothing. With `isBusy` it can neither be
  confirmed again nor left; with `isConfirmDisabled` it can still be cancelled. It does not close by itself: keep it
  open while you send, so it can say so and show what was refused. It holds a form of its own, so keep it outside any
  other form.
- The words are `labels`, in English by default.
