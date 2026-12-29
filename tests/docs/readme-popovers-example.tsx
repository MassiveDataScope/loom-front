import { Button, CopyButton, MenuButton, Popover, Tooltip } from "@massivedatascope/loom-front/ui";

export function RowActions({ id, onDelete }: { id: string; onDelete: () => void }) {
  return (
    <>
      <CopyButton text={id} label="Copy" name="Copy the order id" />
      <MenuButton
        label="Order actions"
        isIconOnly
        items={[
          { key: "open", label: "Open", href: `/orders/${id}` },
          { key: "delete", label: "Delete", isDangerous: true, onChoose: onDelete },
        ]}
      />
      <Popover label="About" title="About this order">
        <p>Order {id}</p>
      </Popover>
      <Tooltip text="Reads the order again">
        <Button>Refresh</Button>
      </Tooltip>
    </>
  );
}
