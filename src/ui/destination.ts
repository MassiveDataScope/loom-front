/** How a piece of navigation leads somewhere: by a link, or by calling its host. Exactly one of the two. */
export type Destination<Target> =
  | { readonly hrefOf: (target: Target) => string; readonly onChoose?: never }
  | { readonly hrefOf?: never; readonly onChoose: (target: Target) => void };
