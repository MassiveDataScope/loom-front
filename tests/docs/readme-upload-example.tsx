import { useCommand } from "@massivedatascope/loom-front/query";
import { Button, ErrorNotice, FileField, Form, NumberField, TextAreaField } from "@massivedatascope/loom-front/ui";
import { useRef } from "react";

interface PassengerUploadProps {
  /** `client.api.POST("/passengers", { body: { list: "" }, bodySerializer: () => body })` sends the form itself. */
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
