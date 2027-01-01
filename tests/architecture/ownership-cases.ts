/** What `ownership.test.ts` tells apart. Nothing runs it. */
export class Owner {
  constructor(readonly name: string) {}
}

export function ofOne(owner: Owner) {
  return owner.name;
}
export const ofMany = (owners: readonly Owner[]) => owners.length;
export const ofAnOptional = (limit: number, owner?: Owner | null) => owner?.name.slice(limit);
export function ofADestructured({ name }: Owner) {
  return name;
}

export const ofPrimitives = (text: string, limit: number) => text.slice(0, limit);
export const ofPlainData = (owner: { readonly name: string }) => owner.name;
export const ofForeignData = (date: Date, sizes: Map<string, number>) => sizes.get(date.toISOString());
export const useOwner = (owner: Owner) => owner.name;

export class OneStatic {
  static readonly nameOf = (text: string) => text;
}
export class ManyStatics {
  static readonly LIMIT = 1;
  static first() {}
  static second() {}
}
export class WithAnEmptyConstructor {
  private constructor() {}
  static only() {}
}
export class Derived extends Owner {
  static only() {}
}
