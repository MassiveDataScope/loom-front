import { useState } from "react";
import { ApiError, Violation } from "../src/core";
import { QueryStore, QueryStoreProvider, useCommand } from "../src/query";
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  DateField,
  FileField,
  Form,
  NumberField,
  Panel,
  PeriodField,
  RadioField,
  SelectField,
  TextAreaField,
  TextField,
  type Period,
} from "../src/ui";
import styles from "./playground.module.css";

const ANSWER_AFTER_MS = 300;
const UNPROCESSABLE = 422;
const ROOMS = [
  { value: "single", label: "Single" },
  { value: "double", label: "Double" },
];
const MEALS = [
  { value: "none", label: "No meals" },
  { value: "breakfast", label: "Breakfast" },
] as const;
const REASONS = [
  { value: "plans", label: "Plans changed" },
  { value: "other", label: "Another reason" },
] as const;

type Meal = (typeof MEALS)[number]["value"];
type Reason = (typeof REASONS)[number]["value"];

/** A server played in the page: it always refuses, for fields that are on screen and for one that is not. */
class RefusingServer {
  refuse(violations: readonly Violation[]): Promise<never> {
    const detail = { code: "invalid", message: "Refused", violations };
    return new Promise((_, reject) => {
      setTimeout(() => reject(ApiError.fromLoomBody(UNPROCESSABLE, { detail })), ANSWER_AFTER_MS);
    });
  }
}

const server = new RefusingServer();
const store = new QueryStore();

function BookingForm() {
  const [meal, setMeal] = useState<Meal>("none");
  const [stay, setStay] = useState<Period>({ from: "", to: "" });
  const [wantsEmail, setWantsEmail] = useState(false);
  const { state, send } = useCommand({
    send: () =>
      server.refuse([
        new Violation("guest", "No guest of this name"),
        new Violation("email", "Not an address"),
        new Violation("credit", "Not enough left"),
      ]),
  });
  return (
    <Form
      aria-label="Booking"
      violations={state.status === "failed" ? state.error.violations : undefined}
      onSubmit={() => send(undefined)}
    >
      <TextField name="guest" label="Guest" hint="As on the passport" autoComplete="off" />
      <SelectField name="room" label="Room" options={ROOMS} />
      <RadioField name="meal" label="Meals" options={MEALS} value={meal} onChange={setMeal} />
      <DateField name="arrival" label="Flight day" />
      <PeriodField label="Stay" names={{ from: "since", to: "until" }} value={stay} onChange={setStay} />
      <CheckboxField
        name="confirmByEmail"
        label="Confirm by email"
        checked={wantsEmail}
        onChange={(event) => setWantsEmail(event.target.checked)}
      />
      {wantsEmail ? <TextField name="email" label="Email" type="email" autoComplete="off" /> : null}
      <div className={styles.row}>
        <Button type="submit" variant="primary" isBusy={state.status === "sending"}>
          Book
        </Button>
      </div>
    </Form>
  );
}

function LuggageForm() {
  const [weight, setWeight] = useState("");
  const { state, send } = useCommand({
    send: () =>
      server.refuse([
        new Violation("notes", "No links, please"),
        new Violation("weight", "Over the limit"),
        new Violation("passengers", "Ana is listed twice"),
      ]),
  });
  return (
    <Form
      aria-label="Luggage"
      violations={state.status === "failed" ? state.error.violations : undefined}
      onSubmit={() => send(undefined)}
    >
      <TextAreaField name="notes" label="Notes" hint="What the crew should know" />
      <div className={styles.row}>
        <TextField name="tag" label="Tag" autoComplete="off" />
        <NumberField
          name="weight"
          label="Weight"
          unit="kg"
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
        />
      </div>
      <FileField
        name="passengers"
        label="Passenger list"
        hint="A CSV of 1,000 bytes at most"
        accept=".csv"
        maxBytes={1000}
      />
      <div className={styles.row}>
        <Button type="submit" variant="primary" isBusy={state.status === "sending"}>
          Register luggage
        </Button>
        <Button type="reset">Clear</Button>
      </div>
    </Form>
  );
}

function CancelBooking() {
  const [isAsked, setIsAsked] = useState(false);
  const [reason, setReason] = useState<Reason>("plans");
  const { state, send, reset } = useCommand({
    send: () => server.refuse([new Violation("penalty", "The booking carries a penalty")]),
  });
  return (
    <div className={styles.row}>
      <Button
        variant="danger"
        onClick={() => {
          reset();
          setIsAsked(true);
        }}
      >
        Cancel the booking
      </Button>
      <ConfirmDialog
        isOpen={isAsked}
        title="Cancel this booking?"
        confirmLabel="Cancel it"
        labels={{ cancel: "Keep it" }}
        isDangerous
        isBusy={state.status === "sending"}
        violations={state.status === "failed" ? state.error.violations : undefined}
        onConfirm={() => send(undefined)}
        onCancel={() => setIsAsked(false)}
      >
        <RadioField name="reason" label="Reason" options={REASONS} value={reason} onChange={setReason} />
        {reason === "other" ? <TextField name="detail" label="Which reason" autoComplete="off" /> : null}
      </ConfirmDialog>
    </div>
  );
}

/** A form and a confirmation that send with `useCommand` to a server that answers 422. */
export function FormsDemo() {
  return (
    <Panel title="Forms">
      <QueryStoreProvider store={store}>
        <div className={styles.stack}>
          <BookingForm />
          <LuggageForm />
          <CancelBooking />
        </div>
      </QueryStoreProvider>
    </Panel>
  );
}
