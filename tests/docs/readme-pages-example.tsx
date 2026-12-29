import { useState } from "react";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { QueryStore, QueryStoreProvider, QueryView, useRead, type Read } from "@massivedatascope/loom-front/query";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });
const bikes = (page: number): Read<{ names: string[] }> => ({
  key: ["bikes", page],
  load: async ({ signal }) => (await client.api.GET("/bikes", { params: { query: { page } }, signal })).data!,
});
export const store = new QueryStore();

function Bikes() {
  const [page, setPage] = useState(1);
  const query = useRead(bikes(page), { keepsPrevious: true });
  const isPrevious = query.state.status === "ready" && query.state.isPrevious;
  return (
    <>
      <QueryView query={query}>
        {({ names }) => (
          <ul aria-busy={isPrevious}>
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        )}
      </QueryView>
      <button onClick={() => setPage(page + 1)}>Next page</button>
    </>
  );
}

export const App = () => (
  <QueryStoreProvider store={store}>
    <Bikes />
  </QueryStoreProvider>
);
