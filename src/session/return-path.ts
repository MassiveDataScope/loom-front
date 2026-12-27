/** Control characters, and the backslash the URL parser reads as a slash. */
const FORBIDDEN_AS_WRITTEN = /[\p{Cc}\\]/u;
/** C0 and DEL, still encoded: decoded, the parser would strip some of them and move the slashes together. */
const ENCODED_CONTROL = /%(?:[01][0-9a-f]|7f)/i;
const PERCENT_BYTE = /%([0-9a-f]{2})/gi;
/** Encoded more times than this, an address is refused rather than decoded further. */
const MAX_DECODINGS = 3;
const WEB_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * An address of this very site, safe to navigate back to after signing in. It is kept as path, query and
 * fragment, so it can never name another origin.
 */
export class ReturnPath {
  private constructor(readonly path: string) {}

  /**
   * @param url - A relative or absolute address, compared with the page's origin by the WHATWG URL algorithm.
   * @returns `null` for any other origin, for what would leave it once decoded, and outside a page.
   */
  static from(url: string): ReturnPath | null {
    const origin = globalThis.location?.origin;
    if (!origin || !url || FORBIDDEN_AS_WRITTEN.test(url)) return null;
    const address = ReturnPath.addressWithin(origin, url);
    if (!address || !ReturnPath.staysWhenDecoded(origin, address.pathname)) return null;
    return new ReturnPath(`${address.pathname}${address.search}${address.hash}`);
  }

  toString(): string {
    return this.path;
  }

  /** The address `url` names, if it is a page of `origin` whose path cannot be read as another authority. */
  private static addressWithin(origin: string, url: string): URL | null {
    let address: URL;
    try {
      address = new URL(url, origin);
    } catch {
      return null;
    }
    const isThisSite = address.origin === origin && WEB_PROTOCOLS.has(address.protocol);
    const hasUserinfo = address.username !== "" || address.password !== "";
    return isThisSite && !hasUserinfo && !address.pathname.startsWith("//") ? address : null;
  }

  /** A router may decode the path before navigating: each decoding must still be a page of `origin`. */
  private static staysWhenDecoded(origin: string, pathname: string): boolean {
    let current = pathname;
    for (let decoding = 0; decoding <= MAX_DECODINGS; decoding++) {
      if (ENCODED_CONTROL.test(current)) return false;
      const next = current.replace(PERCENT_BYTE, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      if (next === current) return true;
      if (!ReturnPath.addressWithin(origin, next.replaceAll("\\", "/"))) return false;
      current = next;
    }
    return false;
  }
}
