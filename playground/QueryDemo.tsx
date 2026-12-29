import { startTransition, useState, ViewTransition } from "react";
import { ApiError } from "../src/core";
import { QueryStore, QueryStoreProvider, QueryView, useCommand, useRead, type Read } from "../src/query";
import { Button, Panel } from "../src/ui";
import styles from "./playground.module.css";

const ANSWER_AFTER_MS = 300;

interface DemoRecord {
  readonly id: string;
  readonly name: string;
  readonly visits: number;
}

/** A server played in the page. */
class DemoRecords {
  private readonly records = new Map(
    ["Alpha", "Beta"].map((name) => [name.toLowerCase(), { id: name.toLowerCase(), name, visits: 0 }]),
  );

  readonly list: Read<readonly DemoRecord[]> = {
    key: ["records"],
    load: () => this.answer(() => [...this.records.values()]),
  };

  record(id: string): Read<DemoRecord> {
    return { key: ["records", id], load: () => this.answer(() => this.find(id)) };
  }

  visit(id: string): Promise<DemoRecord> {
    return this.answer(() => {
      const record = this.find(id);
      const visited = { ...record, visits: record.visits + 1 };
      this.records.set(id, visited);
      return visited;
    });
  }

  private find(id: string): DemoRecord {
    const record = this.records.get(id);
    if (!record) throw ApiError.fromLoomBody(404, undefined);
    return record;
  }

  private answer<Value>(give: () => Value): Promise<Value> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          resolve(give());
        } catch (error) {
          reject(error as ApiError);
        }
      }, ANSWER_AFTER_MS);
    });
  }
}

const server = new DemoRecords();
const store = new QueryStore();

function RecordDetail({ id }: { readonly id: string }) {
  const record = useRead(server.record(id));
  const { state, send } = useCommand({ send: () => server.visit(id), refreshes: [["records"]] });
  return (
    <QueryView query={record}>
      {({ name, visits }) => (
        <div className={styles.row}>
          <p>
            {name}: {visits} visits
          </p>
          <Button onClick={() => send(undefined)} disabled={state.status === "sending"}>
            Add a visit
          </Button>
        </div>
      )}
    </QueryView>
  );
}

function Records() {
  const list = useRead(server.list);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={styles.stack}>
      <QueryView query={list}>
        {(records) => (
          <div className={styles.row}>
            {records.map(({ id, name }) => (
              <Button key={id} aria-pressed={open === id} onClick={() => startTransition(() => setOpen(id))}>
                Open {name}
              </Button>
            ))}
            <Button onClick={() => store.refresh()}>Refresh</Button>
          </div>
        )}
      </QueryView>
      <ViewTransition key={open ?? "none"}>
        <div>{open ? <RecordDetail id={open} /> : <p>Nothing open.</p>}</div>
      </ViewTransition>
    </div>
  );
}

/** Reads shared and cancelled by the store, a command that refreshes them, and a screen change with a transition. */
export function QueryDemo() {
  return (
    <Panel title="Queries">
      <QueryStoreProvider store={store}>
        <Records />
      </QueryStoreProvider>
    </Panel>
  );
}
