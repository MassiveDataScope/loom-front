import type { Read } from "../src/query";
import type { DataTableGroup, TableSort } from "../src/ui";

const ANSWER_AFTER_MS = 150;
const PAGE_SIZE = 12;
const ENTRIES_PER_PAGE = 5;
const ENTRY_COUNT = 14;

export const FINISHES = ["Oak", "Steel", "Linen", "Cork"] as const;
const FAMILIES = ["Desk lamps", "Floor lamps", "Wall lamps"] as const;
const NAMES = ["Amber", "Birch", "Cedar", "Dune", "Ember", "Fjord", "Grove", "Haze", "Iris", "Jade", "Kite", "Loch"];
/** The one word the search understands. */
export const TALL = "tall";
export const ENTRY_KINDS = ["Added", "Changed"] as const;

export interface Lamp {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly finish: string;
  readonly height: number;
  readonly stock: number;
}

export interface LampQuery {
  readonly finish: string | null;
  readonly words: readonly string[];
  readonly sort: TableSort;
  readonly page: number;
}

export interface LampPage {
  /** The page's lamps by family; grouped here, so that each answer keeps the same rows between draws. */
  readonly groups: readonly DataTableGroup<Lamp>[];
  readonly totalCount: number;
  readonly limit: number;
  readonly hasNext: boolean;
  /** How many lamps each finish would leave. */
  readonly finishCounts: Readonly<Record<string, number>>;
  readonly allCount: number;
}

export interface Entry {
  readonly id: number;
  readonly kind: (typeof ENTRY_KINDS)[number];
  readonly lamp: string;
}

export interface EntryPage {
  readonly entries: readonly Entry[];
  readonly nextCursor: number | null;
}

/** A server played in the page: invented lamps and what happened to them. */
export class ListingShelf {
  // No lamp is made of cork, so that one choice leads nowhere.
  private readonly lamps: readonly Lamp[] = Array.from({ length: 36 }, (_, index) => ({
    id: `lamp-${index}`,
    name: `${NAMES[index % NAMES.length]} ${1 + Math.floor(index / NAMES.length)}`,
    family: FAMILIES[index % FAMILIES.length] as string,
    finish: FINISHES[index % (FINISHES.length - 1)] as string,
    height: 20 + ((index * 37) % 90),
    stock: (index * 7) % 23,
  }));

  /** The words the search understands; any other narrows nothing. */
  readonly knownWords: readonly string[] = [TALL];

  page(query: LampQuery): Read<LampPage> {
    return { key: ["lamps", query], load: () => this.answer(() => this.find(query)) };
  }

  entries(kind: string | null, after: number | null): Read<EntryPage> {
    return { key: ["entries", kind, after], load: () => this.answer(() => this.history(kind, after)) };
  }

  private find({ finish, words, sort, page }: LampQuery): LampPage {
    const worded = words.includes(TALL) ? this.lamps.filter((lamp) => lamp.height > 40) : this.lamps;
    const sign = sort.direction === "ascending" ? 1 : -1;
    const found = worded
      .filter((lamp) => finish === null || lamp.finish === finish)
      .sort((one, other) => {
        const byColumn = sort.column === "name" ? one.name.localeCompare(other.name) : one.height - other.height;
        return one.family.localeCompare(other.family) || sign * byColumn;
      });
    return {
      groups: this.byFamily(found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)),
      totalCount: found.length,
      limit: PAGE_SIZE,
      hasNext: page * PAGE_SIZE < found.length,
      finishCounts: Object.fromEntries(
        FINISHES.map((each) => [each, worded.filter((lamp) => lamp.finish === each).length]),
      ),
      allCount: worded.length,
    };
  }

  private byFamily(lamps: readonly Lamp[]): readonly DataTableGroup<Lamp>[] {
    return [...new Set(lamps.map((lamp) => lamp.family))].map((family) => {
      const rows = lamps.filter((lamp) => lamp.family === family);
      return { key: family, heading: `${family} (${rows.length})`, rows };
    });
  }

  private history(kind: string | null, after: number | null): EntryPage {
    const all = Array.from({ length: ENTRY_COUNT }, (_, index) => ({
      id: ENTRY_COUNT - index,
      kind: ENTRY_KINDS[index % ENTRY_KINDS.length] as Entry["kind"],
      lamp: this.lamps[index]?.name ?? "",
    }));
    const older = all.filter((entry) => (kind === null || entry.kind === kind) && (after === null || entry.id < after));
    const entries = older.slice(0, ENTRIES_PER_PAGE);
    return { entries, nextCursor: older.length > entries.length ? (entries.at(-1)?.id ?? null) : null };
  }

  private answer<Value>(give: () => Value): Promise<Value> {
    performance.mark("listing:request");
    return new Promise((resolve) => setTimeout(() => resolve(give()), ANSWER_AFTER_MS));
  }
}
