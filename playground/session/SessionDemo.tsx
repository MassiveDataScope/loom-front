import { useEffect, useState } from "react";
import { Panel } from "../../src/ui";
import { ChoiceGroup } from "../ChoiceGroup";
import { DemoProduct, SESSION_MODES, type SessionMode } from "./DemoProduct";
import { ProductScreen } from "./ProductScreen";
import { ServerControls } from "./ServerControls";
import styles from "./SessionDemo.module.css";

/** The session pieces over a server simulated in the page, with the server's side kept apart from the product's. */
export function SessionDemo() {
  const [product, setProduct] = useState(() => new DemoProduct("Cookie"));
  useEffect(() => product.connect(), [product]);

  const choose = (mode: SessionMode) => {
    if (mode !== product.mode) setProduct(new DemoProduct(mode));
  };

  return (
    <Panel
      title="Session"
      actions={<ChoiceGroup label="Credential" choices={SESSION_MODES} chosen={product.mode} onChoose={choose} />}
    >
      <p className={styles.intro}>
        The simulated server lives in each tab and is not shared between tabs: sign in in two, sign out in one and the
        other follows.
      </p>
      <div key={product.mode} className={styles.sides}>
        <ProductScreen product={product} />
        <ServerControls product={product} />
      </div>
    </Panel>
  );
}
