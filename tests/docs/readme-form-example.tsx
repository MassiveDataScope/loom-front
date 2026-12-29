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
