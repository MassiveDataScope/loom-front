import type { IncomingMessage, ServerResponse } from "node:http";

const HOUR = 3600;

/** The server behind the closing warning's page. Its time moves only when a test says so. */
export class NoticeServer {
  /** Requests received, by what they asked. */
  asked = { account: 0, time: 0, extend: 0 };
  private nowSeconds = 0;
  private startedAt = 0;
  private usedAt = 0;
  private isOver = false;
  private maxSeconds = 12 * HOUR;

  reset(maxSeconds = 12 * HOUR): void {
    this.asked = { account: 0, time: 0, extend: 0 };
    this.startedAt = this.usedAt = this.nowSeconds;
    this.maxSeconds = maxSeconds;
    this.isOver = false;
  }

  pass(seconds: number): void {
    this.nowSeconds += seconds;
  }

  /** Signing out of another product ends the session of them all. */
  endSession(): void {
    this.isOver = true;
  }

  readonly handle = (request: IncomingMessage, response: ServerResponse): boolean => {
    if (!request.url?.startsWith("/api/")) return false;
    request.resume();
    this.answer(`${request.method} ${request.url}`, response);
    return true;
  };

  private answer(route: string, response: ServerResponse): void {
    if (route === "GET /api/session") {
      this.asked.account++;
      return this.send(response, this.time() && { id: "u-1", name: "Ada", roles: [] });
    }
    if (route === "GET /api/session/time") {
      this.asked.time++;
      return this.send(response, this.time());
    }
    if (route === "POST /api/session/extend") {
      this.asked.extend++;
      if (this.time()) this.usedAt = this.nowSeconds;
      return this.send(response, this.time());
    }
    this.isOver = true;
    this.send(response, {});
  }

  private time(): { idleSeconds: number; maxSeconds: number } | null {
    const idleSeconds = HOUR - (this.nowSeconds - this.usedAt);
    const maxSeconds = this.maxSeconds - (this.nowSeconds - this.startedAt);
    this.isOver ||= idleSeconds <= 0 || maxSeconds <= 0;
    return this.isOver ? null : { idleSeconds, maxSeconds };
  }

  private send(response: ServerResponse, body: object | null): void {
    response.writeHead(body ? 200 : 401, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify(body ?? { detail: { code: "unauthorized", message: "No session" } }));
  }
}
