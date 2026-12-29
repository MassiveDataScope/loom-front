/** The methods that change nothing: one may be sent again, and is not left with an unknown outcome. */
export const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);
