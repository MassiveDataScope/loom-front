import { Button, Dialog } from "@massivedatascope/loom-front/ui";
import { useId, useState } from "react";

export function AboutOrder({ id }: { id: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const close = () => setIsOpen(false);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Details</Button>
      <Dialog open={isOpen} titleId={titleId} onClose={close}>
        <h2 id={titleId}>Order {id}</h2>
        <p>Shipped on Monday.</p>
        <Button onClick={close}>Close</Button>
      </Dialog>
    </>
  );
}
