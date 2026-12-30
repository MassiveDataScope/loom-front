# Forms and dates

Use this to draw form controls and to show what the server refused. Import `Form`, `TextField`, `TextAreaField`, `NumberField`, `FileField`, `SelectField`, `CheckboxField`, `RadioField`, `DateField`, `PeriodField`, `ConfirmDialog` and `Button` from `@massivedatascope/loom-front/ui`.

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

- `TextField`, `TextAreaField`, `NumberField`, `FileField`, `SelectField`, `CheckboxField`, `RadioField` and `DateField` take a `name`, a `label`, and optionally a
  `hint`, an `error` of your own and `isLabelHidden`; the rest goes to the native control, except on `FileField`, which
  takes the props listed below.
- A violation is shown beside the field on screen whose `name` is its `field`, so give each field of a form its own. The others are listed at the top of the
  form, so none is lost, also with fields that come and go.
- When a new list of violations arrives, by identity, the focus goes to the first wrong field of the page, or else to
  that list. Pass the same array for as long as it is the same answer, as `ApiError.violations` is.
- A `NumberField` is a text input with the decimal keyboard, not `type="number"`: its value is the text as written, a
  decimal comma included, and the server says whether it will do. `min`, `max` and `step` do nothing. `unit` is shown
  beside the control and read with it. Some phones have no minus sign on that keyboard: pass `inputMode="text"` where
  the number may be negative.
- A `Button` with `isBusy` says it cannot be used, ignores the press and sends no form, also on Enter in a field, and
  keeps the focus, which `disabled` would drop.
- A date is the text `YYYY-MM-DD`, never a `Date`, so no time zone moves it. `PeriodField` holds `{ from, to }`, each
  end limiting the other; a start typed after the end is warned of, not corrected.
- `ConfirmDialog` opens on its first field, or else on the action that loses nothing. With `isBusy` it can neither be
  confirmed again nor left; with `isConfirmDisabled` it can still be cancelled. It does not close by itself: keep it
  open while you send, so it can say so and show what was refused. It holds a form of its own, so keep it outside any
  other form.
- The words are `labels`, in English by default.

## Uploading files

`FileField` is a native `<input type="file">`, so files can also be dropped on it. It takes `accept`, `multiple`,
`maxBytes` (for each file), `required`, `disabled`, `labels`, `ref` and `onChange(files)`.

<!-- readme-upload-example:start -->

```tsx
import { useCommand } from "@massivedatascope/loom-front/query";
import { Button, ErrorNotice, FileField, Form, NumberField, TextAreaField } from "@massivedatascope/loom-front/ui";
import { useRef } from "react";

interface PassengerUploadProps {
  /** Posts the body as it is: `client.api.POST("/passengers", { body: body as never })`. */
  upload(body: FormData): Promise<void>;
}

export function PassengerUpload({ upload }: PassengerUploadProps) {
  const form = useRef<HTMLFormElement>(null);
  const uploading = useCommand({
    send: async (body: FormData) => {
      await upload(body);
      form.current?.reset();
    },
    refreshes: [["passengers"]],
  });
  const refused = uploading.state.status === "failed" ? uploading.state.error : undefined;
  return (
    <Form
      ref={form}
      violations={refused?.violations}
      onSubmit={(event) => uploading.send(new FormData(event.currentTarget))}
    >
      <FileField name="list" label="Passenger list" accept=".csv" maxBytes={5_000_000} required />
      <NumberField name="weight" label="Luggage allowance" unit="kg" />
      <TextAreaField name="notes" label="Notes" />
      <Button type="submit" variant="primary" isBusy={uploading.state.status === "sending"}>
        Upload
      </Button>
      {refused && refused.violations.length === 0 ? <ErrorNotice error={refused} /> : null}
    </Form>
  );
}
```

<!-- readme-upload-example:end -->

- A file that `accept` or `maxBytes` does not take is never kept: the field empties itself, so a `FormData` of the form
  does not carry it, says which and why, and calls `onChange([])`. With `multiple`, one such file empties all.
- The message goes with the next choice or when the form is reset. There is no `value`: a page cannot put files into an
  input, and `form.reset()` empties it, without calling `onChange`.
- The server must always check the type and the size again: this check is only a help to the person.
- `required` is only said to the person: `Form` does not stop an incomplete send, and the server answers with a violation
  of the field. A file field left empty goes in the `FormData` as a file with no name and no bytes.
- `LoomClient` sends a `FormData` as it is. The cast is needed because `openapi-typescript` types a multipart body as an
  object of its fields.
- Put extensions in `accept` (`.csv`), not only types: the system decides the type of a file, and Windows calls many a
  `.csv` something else than `text/csv`.
- `timeoutMs` of `LoomClient` also counts the time the upload takes, so a slow one ends as `unconfirmed` although the
  server may have taken it. Upload with a client that has a longer limit.
