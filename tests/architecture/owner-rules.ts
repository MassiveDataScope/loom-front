import { readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { SourceTree } from "../support/source-tree";
import { ModuleFunctionScanner, type AllowedLooseFunction, type LooseFunctionMotive } from "./loose-functions";

/** A declaration of a source file, named for a rule to report. */
export interface Declared {
  readonly file: string;
  readonly name: string;
}

export interface AllowedOneStaticClass extends Declared {
  readonly motive: LooseFunctionMotive;
  readonly why: string;
}

/** Classes that only hold one static method, each with why it is not an object with state (constitution III). */
export const ALLOWED_ONE_STATIC_CLASSES: readonly AllowedOneStaticClass[] = [
  {
    file: "src/charts/chart-model.ts",
    name: "PlotPointer",
    motive: "pure",
    why: "adapts a DOM pointer event, foreign data",
  },
  {
    file: "src/charts/duration.ts",
    name: "Duration",
    motive: "pure",
    why: "writes a number of milliseconds as text",
  },
  {
    file: "src/charts/marks.ts",
    name: "Hatch",
    motive: "pure",
    why: "geometry over a box and a number",
  },
  {
    file: "src/charts/engine/band-marks.ts",
    name: "BandMarks",
    motive: "framework",
    why: "builds a mark of @tanstack/charts: the boundary with the engine",
  },
  {
    file: "src/charts/engine/line-marks.ts",
    name: "LineMarks",
    motive: "framework",
    why: "builds marks of @tanstack/charts: the boundary with the engine",
  },
  {
    file: "src/charts/engine/shape-painter.ts",
    name: "ShapeMarks",
    motive: "framework",
    why: "builds a mark of @tanstack/charts: the boundary with the engine",
  },
  {
    file: "src/core/timer.ts",
    name: "Timer",
    motive: "pure",
    why: "adapts the browser's timer",
  },
];

const SOURCE_FILE = /\.tsx?$/;
/** The built-in generics that are still the type they are given. */
const WRAPPERS: ReadonlySet<string> = new Set([
  "Readonly",
  "ReadonlyArray",
  "Array",
  "Partial",
  "Required",
  "NonNullable",
]);

/** The source files of the library, each with its path from the repository root and its text. */
export class LibrarySources {
  constructor(private readonly root: string) {}

  read(): { readonly file: string; readonly text: string }[] {
    return new SourceTree(join(this.root, "src"))
      .files((name) => SOURCE_FILE.test(name) && !name.endsWith(".d.ts"))
      .map((path) => ({
        file: relative(this.root, path).split(sep).join("/"),
        text: readFileSync(path, "utf8"),
      }));
  }
}

/**
 * A function registered as pure works on primitive or third-party data: none of its parameters may be a type the
 * project declares: imported from a relative path, or a class, an interface or an alias of an object of its own file.
 * One that is belongs to that type, or to a collaborator of it.
 */
export class PureParameterRule {
  private readonly scanner: ModuleFunctionScanner;

  constructor(
    root: string,
    private readonly allowed: readonly AllowedLooseFunction[],
  ) {
    this.scanner = new ModuleFunctionScanner(root);
  }

  violationsIn(file: string, text: string): (Declared & { readonly types: string })[] {
    const pure = new Set(
      this.allowed.filter((entry) => entry.file === file && entry.motive === "pure").map(({ name }) => name),
    );
    if (pure.size === 0) return [];
    const declarations = this.scanner.declarationsIn(file, text).filter(([name]) => pure.has(name));
    return declarations.flatMap(([name, node]) => {
      const own = this.projectTypesOf(node.getSourceFile());
      const types = node.parameters.flatMap((parameter) => this.typesIn(parameter.type, own));
      return types.length === 0 ? [] : [{ file, name, types: types.join(", ") }];
    });
  }

  private projectTypesOf(source: ts.SourceFile): ReadonlySet<string> {
    const own = new Set(
      source.statements.flatMap((statement) => {
        if (ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
          return statement.name ? [statement.name.text] : [];
        }
        return ts.isImportDeclaration(statement) ? this.relativelyImported(statement) : [];
      }),
    );
    const aliases = source.statements.filter(ts.isTypeAliasDeclaration);
    // Again while one is added: an alias may name another declared after it.
    let size: number;
    do {
      size = own.size;
      for (const { name, type } of aliases) if (this.describesObject(type, own)) own.add(name.text);
    } while (own.size > size);
    return own;
  }

  /** Whether an alias stands for an object, and not for primitives or literals alone. */
  private describesObject(type: ts.TypeNode | undefined, own: ReadonlySet<string>): boolean {
    if (!type) return false;
    if (ts.isTypeLiteralNode(type)) return true;
    // The keys of an object are strings.
    if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.KeyOfKeyword) return false;
    if (ts.isTypeReferenceNode(type)) return this.typesOfReference(type, own).length > 0 || this.wrapsObject(type, own);
    return this.partsOf(type).some((part) => this.describesObject(part, own));
  }

  private wrapsObject({ typeName, typeArguments }: ts.TypeReferenceNode, own: ReadonlySet<string>): boolean {
    return this.isWrapper(typeName) && (typeArguments ?? []).some((argument) => this.describesObject(argument, own));
  }

  private isWrapper(typeName: ts.EntityName): boolean {
    return ts.isIdentifier(typeName) && WRAPPERS.has(typeName.text);
  }

  private relativelyImported({ moduleSpecifier, importClause }: ts.ImportDeclaration): string[] {
    if (!ts.isStringLiteral(moduleSpecifier) || !moduleSpecifier.text.startsWith(".") || !importClause) return [];
    const { name, namedBindings } = importClause;
    const names = name ? [name.text] : [];
    if (!namedBindings) return names;
    if (ts.isNamespaceImport(namedBindings)) return [...names, namedBindings.name.text];
    return [...names, ...namedBindings.elements.map((element) => element.name.text)];
  }

  /** The project types a parameter is made of, itself or within it. */
  private typesIn(type: ts.TypeNode | undefined, own: ReadonlySet<string>): string[] {
    if (!type) return [];
    if (ts.isTypeReferenceNode(type)) return this.typesOfReference(type, own);
    return this.partsOf(type).flatMap((part) => this.typesIn(part, own));
  }

  /** The types an array, a tuple, a union, a `readonly` or a type written in place is made of. */
  private partsOf(type: ts.TypeNode): readonly (ts.TypeNode | undefined)[] {
    if (ts.isArrayTypeNode(type)) return [type.elementType];
    if (ts.isTupleTypeNode(type)) return type.elements;
    if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) return type.types;
    if (ts.isTypeLiteralNode(type)) return type.members.filter(ts.isPropertySignature).map((member) => member.type);
    const isWrapped = ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type) || ts.isNamedTupleMember(type);
    return isWrapped ? [type.type] : [];
  }

  /** The arguments of a third-party generic are that library's data; those of `Readonly<>` and its like are ours. */
  private typesOfReference({ typeName, typeArguments }: ts.TypeReferenceNode, own: ReadonlySet<string>): string[] {
    let first: ts.EntityName = typeName;
    while (ts.isQualifiedName(first)) first = first.left;
    if (own.has(first.text)) return [first.text];
    if (!this.isWrapper(typeName)) return [];
    return (typeArguments ?? []).flatMap((argument) => this.typesIn(argument, own));
  }
}

/**
 * A class with no constructor that gives it state, no instance member and a single public static method is a loose function in a wrapper:
 * it is registered with its motive, or it becomes an object with the data it works on.
 */
export class OneStaticClassRule {
  constructor(private readonly allowed: readonly AllowedOneStaticClass[]) {}

  /** The classes of a file that are such a wrapper. */
  wrappersIn(file: string, text: string): Declared[] {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    return source.statements
      .filter(ts.isClassDeclaration)
      .filter((declaration) => this.isWrapper(declaration))
      .map((declaration) => ({ file, name: declaration.name?.text ?? "default" }));
  }

  violationsIn(wrappers: readonly Declared[]): Declared[] {
    return wrappers.filter((found) => !this.allowed.some((entry) => this.isSame(entry, found)));
  }

  /** Registered entries with no such class, so the list cannot rot. */
  staleEntriesFor(wrappers: readonly Declared[]): AllowedOneStaticClass[] {
    return this.allowed.filter((entry) => !wrappers.some((found) => this.isSame(entry, found)));
  }

  private isSame(one: Declared, other: Declared): boolean {
    return one.file === other.file && one.name === other.name;
  }

  private isWrapper({ heritageClauses, members }: ts.ClassDeclaration): boolean {
    // A subclass has the constructor and the members of its base.
    if (heritageClauses?.some(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)) return false;
    const hasInstance = members.some((member) =>
      ts.isConstructorDeclaration(member) ? this.givesState(member) : !this.isStatic(member),
    );
    return !hasInstance && members.filter((member) => this.isPublicStaticMethod(member)).length === 1;
  }

  /** An empty constructor with no parameters, private or not, gives the class nothing. */
  private givesState({ parameters, body }: ts.ConstructorDeclaration): boolean {
    return parameters.length > 0 || (body?.statements.length ?? 0) > 0;
  }

  private isStatic(member: ts.ClassElement): boolean {
    if (ts.isClassStaticBlockDeclaration(member) || ts.isSemicolonClassElement(member)) return true;
    return this.has(member, ts.SyntaxKind.StaticKeyword);
  }

  private isPublicStaticMethod(member: ts.ClassElement): boolean {
    if (!this.has(member, ts.SyntaxKind.StaticKeyword)) return false;
    if (this.has(member, ts.SyntaxKind.PrivateKeyword) || this.has(member, ts.SyntaxKind.ProtectedKeyword))
      return false;
    if (member.name && ts.isPrivateIdentifier(member.name)) return false;
    if (ts.isMethodDeclaration(member)) return true;
    const value = ts.isPropertyDeclaration(member) ? member.initializer : undefined;
    return value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value));
  }

  private has(member: ts.ClassElement, kind: ts.SyntaxKind): boolean {
    return (
      ts.canHaveModifiers(member) && (ts.getModifiers(member)?.some((modifier) => modifier.kind === kind) ?? false)
    );
  }
}
