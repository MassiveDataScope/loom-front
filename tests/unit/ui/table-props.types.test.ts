import { describe, expectTypeOf, it } from "vitest";
import type {
  CursorPaginationProps,
  DataTableProps,
  FacetListProps,
  FilterTagsProps,
  PaginationProps,
} from "../../../src/ui";

interface Row {
  readonly id: string;
}

type Shared = Pick<DataTableProps<Row>, "columns" | "rowKey">;
type Go = () => void;
type To = () => string;

describe("exactly one of each pair", () => {
  it("names a table once and gives it rows or groups", () => {
    expectTypeOf<Shared & { label: string; rows: Row[] }>().toExtend<DataTableProps<Row>>();
    expectTypeOf<Shared & { labelledBy: string; groups: [] }>().toExtend<DataTableProps<Row>>();
  });

  it("groups what selects and what sorts, so that neither comes by halves", () => {
    type Named = Shared & { label: string; rows: Row[] };
    type Selecting = Named & { selection: { selectedKey: null; onSelect: Go } };
    type OpenOnly = Named & { selection: { selectedKey: null; onOpen: Go } };
    type OrderOnly = Named & { sorting: { current: null } };
    expectTypeOf<Selecting>().toExtend<DataTableProps<Row>>();
    // @ts-expect-error: opening without selecting.
    expectTypeOf<OpenOnly>().toExtend<DataTableProps<Row>>();
    // @ts-expect-error: an order nobody can ask for.
    expectTypeOf<OrderOnly>().toExtend<DataTableProps<Row>>();
  });

  it("names a table with one name and gives it one kind of content", () => {
    // @ts-expect-error: no name.
    expectTypeOf<Shared & { rows: Row[] }>().toExtend<DataTableProps<Row>>();
    // @ts-expect-error: two names.
    expectTypeOf<Shared & { label: string; labelledBy: string; rows: Row[] }>().toExtend<DataTableProps<Row>>();
    // @ts-expect-error: no rows.
    expectTypeOf<Shared & { label: string }>().toExtend<DataTableProps<Row>>();
    // @ts-expect-error: rows and groups.
    expectTypeOf<Shared & { label: string; rows: Row[]; groups: [] }>().toExtend<DataTableProps<Row>>();
  });

  it("moves through pages by link or by function", () => {
    type Page = { page: number; limit: number; totalCount: number; hasNext: boolean; label: string };
    expectTypeOf<Page & { hrefOf: To }>().toExtend<PaginationProps>();
    expectTypeOf<Page & { onChoose: Go }>().toExtend<PaginationProps>();
    // @ts-expect-error: neither.
    expectTypeOf<Page>().toExtend<PaginationProps>();
    // @ts-expect-error: both.
    expectTypeOf<Page & { hrefOf: To; onChoose: Go }>().toExtend<PaginationProps>();

    type Cursor = { isFirstPage: boolean; nextCursor: number | null; label: string };
    expectTypeOf<Cursor & { onChoose: Go }>().toExtend<CursorPaginationProps<number>>();
    // @ts-expect-error: neither.
    expectTypeOf<Cursor>().toExtend<CursorPaginationProps<number>>();
  });

  it("chooses a facet and removes a tag by link or by function", () => {
    type Facets = { label: string; options: []; selected: null };
    expectTypeOf<Facets & { onChoose: Go }>().toExtend<FacetListProps>();
    // @ts-expect-error: both.
    expectTypeOf<Facets & { onChoose: Go; hrefOf: To }>().toExtend<FacetListProps>();
    type Tags = { label: string; tags: [] };
    expectTypeOf<Tags & { hrefOf: To }>().toExtend<FilterTagsProps>();
    // @ts-expect-error: both.
    expectTypeOf<Tags & { onChoose: Go; hrefOf: To }>().toExtend<FilterTagsProps>();
  });
});
