import { MemorySessionGateway, type MemorySessionGatewayOptions } from "../../../src/testing/session-doubles";
import { describeSessionGatewayContract } from "../../../src/testing/vitest/session-gateway.contract";
import type { SessionAccount } from "../../../src/core/session-account";
import type { CredentialComparison, RenewalOutcome } from "../../../src/session/session-gateway";

/** Drops the roles. */
class NoRolesGateway extends MemorySessionGateway {
  override async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    const account = await super.loadAccount(signal);
    return account && { ...account, roles: [] };
  }
}

/** Makes up a guest when nobody had signed in. */
class GuestGateway extends MemorySessionGateway {
  private readonly wasEmpty: boolean;

  constructor(options: MemorySessionGatewayOptions) {
    super(options);
    this.wasEmpty = !options.account;
  }

  override async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    const account = await super.loadAccount(signal);
    return this.wasEmpty ? { id: "guest", name: "Guest", roles: [] } : account;
  }
}

/** Ends the session on the second renewal. */
class RenewsOnceGateway extends MemorySessionGateway {
  override async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    const outcome = await super.renew(signal, accountId);
    return this.renewals > 1 ? "ended" : outcome;
  }
}

/** Never looks at whose the credential is. */
class IgnoresOwnerGateway extends MemorySessionGateway {
  override renew(signal: AbortSignal): Promise<RenewalOutcome> {
    return super.renew(signal, null);
  }
}

/** Takes every account for another one while nobody was open yet. */
class NobodyIsSomeoneGateway extends MemorySessionGateway {
  override async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    const outcome = await super.renew(signal, accountId);
    return accountId === null ? "replaced" : outcome;
  }
}

/** Says the session goes on whatever the server says. */
class AlwaysRenewsGateway extends MemorySessionGateway {
  override async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    const outcome = await super.renew(signal, accountId);
    return outcome === "ended" ? "renewed" : outcome;
  }
}

/** Keeps answering the account after the server ended the session. */
class RemembersAccountGateway extends MemorySessionGateway {
  private isOver = false;

  override expire(): void {
    this.isOver = true;
  }

  override async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    const outcome = await super.renew(signal, accountId);
    return this.isOver ? "ended" : outcome;
  }
}

/** Takes a server it cannot reach for the end of the session. */
class OfflineMeansEndedGateway extends MemorySessionGateway {
  override async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    try {
      return await super.renew(signal, accountId);
    } catch (error) {
      if (signal.aborted) throw error;
      return "ended";
    }
  }
}

/** Takes a server it cannot reach for nobody being signed in. */
class OfflineMeansNobodyGateway extends MemorySessionGateway {
  override async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    try {
      return await super.loadAccount(signal);
    } catch (error) {
      if (signal.aborted) throw error;
      return null;
    }
  }
}

/** Answers that it signed out and leaves the session open. */
class KeepsSessionOnSignOutGateway extends MemorySessionGateway {
  override async signOut(): Promise<void> {
    this.signOuts++;
    this.reach();
  }
}

/** Hides that the server did not confirm. */
class SwallowedSignOutGateway extends MemorySessionGateway {
  override async signOut(): Promise<void> {
    await super.signOut().catch(() => undefined);
  }
}

/** Signs out whoever is signed in, whoever it opened. */
class SignsOutWhoeverGateway extends MemorySessionGateway {
  override async signOut(): Promise<void> {
    this.signOuts++;
    this.reach();
    this.account = null;
  }
}

/** Never notices that the browser's credential is another's. */
class NeverNoticesGateway extends MemorySessionGateway {
  override compareCredential(): CredentialComparison {
    return "same";
  }
}

/** Cannot end a session once the same person has started another. */
class StuckAfterSigningInAgainGateway extends MemorySessionGateway {
  private isStale = false;

  override signIn(account: SessionAccount): void {
    this.isStale = account.id === this.signedIn?.id;
    super.signIn(account);
  }

  override async signOut(): Promise<void> {
    if (this.isStale) throw new Error("This session is not the one in force");
    await super.signOut();
  }
}

/** Sends although its signal has aborted. */
class DeafToAbortGateway extends MemorySessionGateway {
  override loadAccount(): Promise<SessionAccount | null> {
    return super.loadAccount(new AbortController().signal);
  }

  override renew(_signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    return super.renew(new AbortController().signal, accountId);
  }
}

for (const Variant of [
  NoRolesGateway,
  GuestGateway,
  RenewsOnceGateway,
  IgnoresOwnerGateway,
  NobodyIsSomeoneGateway,
  AlwaysRenewsGateway,
  RemembersAccountGateway,
  OfflineMeansEndedGateway,
  OfflineMeansNobodyGateway,
  KeepsSessionOnSignOutGateway,
  SwallowedSignOutGateway,
  DeafToAbortGateway,
  SignsOutWhoeverGateway,
  NeverNoticesGateway,
  StuckAfterSigningInAgainGateway,
])
  describeSessionGatewayContract(Variant.name, ({ account }) => {
    const gateway = new Variant({ account });
    return {
      gateway,
      signInAs: (other) => gateway.signIn(other),
      signedIn: () => gateway.signedIn,
      endSession: () => gateway.expire(),
      setReachable: (isReachable) => gateway.setReachable(isReachable),
    };
  });
