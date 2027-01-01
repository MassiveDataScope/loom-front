import ts from "typescript";

const HOOK_NAME = /^use[A-Z]/;

/** Reads, with the types of the whole program, where the logic of its source files lives. */
export class Ownership {
  private readonly checker: ts.TypeChecker;

  constructor(private readonly program: ts.Program) {
    this.checker = program.getTypeChecker();
  }

  /** Module functions given an instance of a project class, whose method they should be. Hooks cannot be methods. */
  misplacedFunctionsIn(file: string): string[] {
    return this.statementsOf(file)
      .flatMap((statement) => this.functionsOf(statement))
      .filter(([name, node]) => !HOOK_NAME.test(name) && node.parameters.some((one) => this.takesAnInstance(one)))
      .map(([name]) => name);
  }

  /** Classes with no instance member: their static methods are functions. */
  statelessClassesIn(file: string): string[] {
    return this.statementsOf(file)
      .filter(ts.isClassDeclaration)
      .filter(({ heritageClauses, members }) => !heritageClauses && !members.some((one) => this.isOfAnInstance(one)))
      .map(({ name }) => name?.text ?? "default");
  }

  private statementsOf(file: string): readonly ts.Statement[] {
    const source = this.program.getSourceFile(file);
    if (!source) throw new Error(`${file} is not in the program`);
    return source.statements;
  }

  private functionsOf(statement: ts.Statement): [name: string, node: ts.SignatureDeclaration][] {
    if (ts.isFunctionDeclaration(statement)) return [[statement.name?.text ?? "default", statement]];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations.flatMap(({ name, initializer }) => {
      const isFunction = initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer));
      return isFunction ? [[name.getText(), initializer] as [string, ts.SignatureDeclaration]] : [];
    });
  }

  private takesAnInstance(parameter: ts.ParameterDeclaration): boolean {
    return this.isInstance(this.checker.getTypeAtLocation(parameter));
  }

  private isInstance(type: ts.Type): boolean {
    if (type.isUnionOrIntersection()) return type.types.some((part) => this.isInstance(part));
    if (this.checker.isArrayLikeType(type)) {
      const element = this.checker.getIndexTypeOfType(type, ts.IndexKind.Number);
      return element !== undefined && this.isInstance(element);
    }
    const declaration = type.symbol?.valueDeclaration;
    return declaration !== undefined && ts.isClassDeclaration(declaration) && !this.isForeign(declaration);
  }

  private isForeign(declaration: ts.Declaration): boolean {
    return declaration.getSourceFile().isDeclarationFile;
  }

  private isOfAnInstance(member: ts.ClassElement): boolean {
    if (ts.isConstructorDeclaration(member)) return member.parameters.length > 0;
    const modifiers = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
    return !modifiers?.some(({ kind }) => kind === ts.SyntaxKind.StaticKeyword);
  }
}
