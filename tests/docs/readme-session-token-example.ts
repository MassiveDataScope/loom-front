import { LoomClient } from "@massivedatascope/loom-front/http";
import { Session, TokenSessionGateway, WebSessionTabs } from "@massivedatascope/loom-front/session";
import { identityProvider } from "./identity-provider";
import type { paths } from "./schema";

const plain = new LoomClient<paths>({ baseUrl: "/api/v1" });

const gateway: TokenSessionGateway = new TokenSessionGateway({
  requestToken: (signal) => identityProvider.accessToken(signal),
  loadAccount: async (token, signal) => {
    const headers = { Authorization: `Bearer ${token}` };
    return (await plain.api.GET("/auth/session", { headers, signal })).data ?? null;
  },
  signOut: (token) => identityProvider.signOut(token),
});
export const session = new Session({ gateway, tabs: new WebSessionTabs({ name: "orders" }) });
export const client = new LoomClient<paths>({ baseUrl: "/api/v1", session, tokenSource: gateway });
