import { Button } from "../src/ui";
import styles from "./playground.module.css";

export interface ChoiceGroupProps<Choice extends string> {
  /** Accessible name of the group. */
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly chosen: Choice;
  onChoose(choice: Choice): void;
}

/** One of a few, as buttons that say which one is pressed. */
export function ChoiceGroup<Choice extends string>({
  label,
  choices,
  chosen,
  onChoose,
}: Readonly<ChoiceGroupProps<Choice>>) {
  return (
    <div className={styles.row} role="group" aria-label={label}>
      {choices.map((choice) => (
        <Button
          key={choice}
          aria-pressed={choice === chosen}
          variant={choice === chosen ? "primary" : "secondary"}
          onClick={() => onChoose(choice)}
        >
          {choice}
        </Button>
      ))}
    </div>
  );
}
