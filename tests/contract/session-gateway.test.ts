import { CookieSessionGateway, TokenSessionGateway } from "../../src/session";
import { MemorySessionGateway } from "../../src/testing/session-doubles";
import { describeSessionGatewayContract } from "../../src/testing/vitest/session-gateway.contract";
import { FakeSessionServer } from "../unit/session/fake-session-server";

describeSessionGatewayContract("MemorySessionGateway", ({ account }) => {
  const gateway = new MemorySessionGateway({ account });
  return {
    gateway,
    signInAs: (other) => gateway.signIn(other),
    signedIn: () => gateway.signedIn,
    endSession: () => gateway.expire(),
    setReachable: (isReachable) => gateway.setReachable(isReachable),
  };
});

describeSessionGatewayContract("CookieSessionGateway", ({ account }) => {
  const server = new FakeSessionServer(account);
  const gateway = new CookieSessionGateway(
    { loadAccount: async () => server.accountFor(), signOut: async (csrfToken) => server.signOut(csrfToken) },
    { loadCsrfToken: () => server.csrfToken },
  );
  return {
    gateway,
    signInAs: (other) => void (server.account = other),
    signedIn: () => server.account,
    endSession: () => server.end(),
    setReachable: (is) => void (server.isReachable = is),
  };
});

describeSessionGatewayContract("TokenSessionGateway", ({ account }) => {
  const server = new FakeSessionServer(account);
  const gateway: TokenSessionGateway = new TokenSessionGateway({
    requestToken: async () => server.issueToken(),
    loadAccount: async (token) => server.accountFor(token),
    signOut: async (token) => server.revoke(token),
  });
  return {
    gateway,
    signInAs: (other) => void (server.account = other),
    signedIn: () => server.account,
    endSession: () => server.end(),
    setReachable: (is) => void (server.isReachable = is),
  };
});
