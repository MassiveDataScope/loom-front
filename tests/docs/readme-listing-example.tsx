import type { NoticeCenter } from "@massivedatascope/loom-front/core";
import { QueryView, useCommand, useRead, type Read } from "@massivedatascope/loom-front/query";
import {
  BulkActions,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorNotice,
  FacetList,
  FilterTags,
  type DataTableColumn,
  type DataTableHandle,
  type FacetOption,
} from "@massivedatascope/loom-front/ui";
import { useEffect, useRef, useState, type RefObject } from "react";

interface Part {
  readonly id: string;
  readonly name: string;
  readonly stock: number;
}

export interface PartsPage {
  readonly parts: readonly Part[];
  readonly materials: readonly FacetOption[];
}

export interface PartsListingProps {
  /** A read of the parts of one material, or of all of them. */
  partsOf(material: string | null): Read<PartsPage>;
  reserve(ids: readonly string[]): Promise<void>;
  readonly notices: NoticeCenter;
}

const COLUMNS: readonly DataTableColumn<Part>[] = [
  { key: "name", header: "Part", cell: (part) => part.name, isRowHeader: true },
  { key: "stock", header: "Stock", cell: (part) => part.stock, alignment: "end" },
];

export function PartsListing({ partsOf, reserve, notices }: PartsListingProps) {
  const [material, setMaterial] = useState<string | null>(null);
  const query = useRead(partsOf(material), { keepsPrevious: true });
  return (
    <QueryView query={query}>
      {({ parts, materials }) => (
        <div className="listing">
          <FacetList
            label="Material"
            all={{ label: "All materials" }}
            options={materials}
            selected={material}
            onChoose={setMaterial}
          />
          <div>
            <FilterTags
              label="Filters in force"
              tags={materials.filter(({ key }) => key === material).map(({ key, label }) => ({ key, name: label }))}
              onChoose={() => setMaterial(null)}
            />
            <ReservableParts parts={parts} reserve={reserve} notices={notices} />
          </div>
        </div>
      )}
    </QueryView>
  );
}

type ReservablePartsProps = Pick<PartsListingProps, "reserve" | "notices"> & Pick<PartsPage, "parts">;

function ReservableParts({ parts, reserve, notices }: ReservablePartsProps) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const table = useRef<DataTableHandle>(null);
  const reservation = useReservation(table, reserve, notices, () => setKeys(new Set()));
  return (
    <>
      <BulkActions count={keys.size} onClear={() => setKeys(new Set())}>
        <Button variant="primary" onClick={reservation.ask}>
          Reserve
        </Button>
      </BulkActions>
      <DataTable
        ref={table}
        label="Parts"
        columns={COLUMNS}
        rows={parts}
        rowKey={(part) => part.id}
        checks={{
          keys,
          onChange: setKeys,
          rowLabel: (part) => `Select ${part.name}`,
          isDisabled: (part) => part.stock === 0,
        }}
      />
      <ConfirmDialog
        isOpen={reservation.isAsked}
        title={`Reserve ${keys.size} parts?`}
        confirmLabel="Yes, reserve"
        isBusy={reservation.isSending}
        onConfirm={() => reservation.send([...keys])}
        onCancel={reservation.cancel}
      >
        {reservation.failure ? <ErrorNotice error={reservation.failure} /> : null}
      </ConfirmDialog>
    </>
  );
}

/** Asks, sends, says how it went and gives the focus back to the table. */
function useReservation(
  table: RefObject<DataTableHandle | null>,
  reserve: PartsListingProps["reserve"],
  notices: NoticeCenter,
  onDone: () => void,
) {
  const rowToFocus = useRef<string | null>(null);
  const [isAsked, setIsAsked] = useState(false);
  const command = useCommand({
    send: async (ids: readonly string[]) => {
      await reserve(ids);
      notices.notify({ tone: "success", title: "Parts reserved" });
      rowToFocus.current = ids[0] ?? null;
      onDone();
      setIsAsked(false);
    },
    refreshes: [["parts"]],
  });
  // The button that opened the dialog is hidden once nothing is checked, so the dialog cannot give it the focus.
  useEffect(() => {
    if (isAsked || rowToFocus.current === null) return;
    table.current?.focusRow(rowToFocus.current);
    rowToFocus.current = null;
  }, [isAsked, table]);
  return {
    isAsked,
    isSending: command.state.status === "sending",
    failure: command.state.status === "failed" ? command.state.error : undefined,
    send: command.send,
    ask: () => {
      command.reset();
      setIsAsked(true);
    },
    cancel: () => setIsAsked(false),
  };
}
