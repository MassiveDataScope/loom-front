import { useState } from "react";
import { ApiError } from "@massivedatascope/loom-front/core";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { Button, ErrorNotice } from "@massivedatascope/loom-front/ui";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });

export function CreateTable() {
  const [error, setError] = useState<ApiError | null>(null);

  async function create() {
    try {
      await client.api.POST("/tables", { body: { name: "orders" } });
      setError(null);
    } catch (failure) {
      setError(ApiError.from(failure, "request_failed"));
    }
  }

  return (
    <>
      <Button onClick={create}>Create table</Button>
      {error ? <ErrorNotice title="Could not create the table" error={error} /> : null}
    </>
  );
}
