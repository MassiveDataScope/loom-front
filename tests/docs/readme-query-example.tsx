import { LoomClient } from "@massivedatascope/loom-front/http";
import { QueryStore, QueryStoreProvider, QueryView, useRead, type Read } from "@massivedatascope/loom-front/query";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });
const bike = (id: string): Read<{ name: string }> => ({
  key: ["bikes", id],
  load: async ({ signal }) => (await client.api.GET("/bikes/{id}", { params: { path: { id } }, signal })).data!,
});
export const store = new QueryStore();

function Bike({ id }: { readonly id: string }) {
  return <QueryView query={useRead(bike(id))}>{({ name }) => <h2>{name}</h2>}</QueryView>;
}

export const App = () => (
  <QueryStoreProvider store={store}>
    <Bike id="7" />
  </QueryStoreProvider>
);
