/**
 * Nexus DSL parser
 *
 * The parser is a small recursive-descent parser over the Nexus lexer.  It
 * deliberately produces the same AST as the public API while avoiding
 * Chevrotain grammar lookahead state (which was left unregistered in the
 * previous implementation).
 */

import { tokenize, Token, tokenToLocation } from "./lexer";
import type {
  Program,
  WorkflowDeclaration,
  AgentDeclaration,
  GateDeclaration,
  ToolDeclaration,
  TypeDeclaration,
  EnumDeclaration,
  PipelineBlock,
  PipelineStep,
  PipelineStepOrBlock,
  ParallelPipeline,
  BranchPipeline,
  LoopPipeline,
  HumanPipeline,
  VerificationBlock,
  VerificationProperty,
  ObservationBlock,
  ObservationHook,
  Expression,
  LiteralExpression,
  VariableExpression,
  BinaryExpression,
  BinaryOperator,
  UnaryExpression,
  CallExpression,
  MemberExpression,
  IndexExpression,
  SourceLocation,
  ImportDeclaration,
  ExportDeclaration,
  Statement,
  TypeReference,
  Parameter,
} from "../ast/types";
import { dummyLocation } from "../ast/types";

export type { Token, TokenType } from "./lexer";

export const parser = {
  parseProgram(code: string, file = "<input>") {
    return parse(code, file);
  },
};

interface ParseError {
  message: string;
  line: number;
  column: number;
  offset: number;
  length: number;
  file: string;
}
class Parser {
  private index = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly file: string,
  ) {}

  parse(): Program {
    const imports: ImportDeclaration[] = [];
    const exports: ExportDeclaration[] = [];
    const declarations: Statement[] = [];

    while (!this.done()) {
      this.separators();
      if (this.done()) break;
      if (this.is("Import")) imports.push(this.parseImport());
      else if (this.is("Export")) exports.push(this.parseExport());
      else if (this.is("Workflow")) declarations.push(this.parseWorkflow());
      else if (this.is("Agent")) declarations.push(this.parseAgent());
      else if (this.is("Tool")) declarations.push(this.parseTool());
      else if (this.is("TypeKw")) declarations.push(this.parseType());
      else if (this.is("Enum")) declarations.push(this.parseEnum());
      else this.advance();
    }

    return {
      kind: "program",
      imports,
      exports,
      declarations,
      location: dummyLocation(this.file),
    };
  }

  private parseImport(): ImportDeclaration {
    const start = this.current();
    this.expect("Import");
    const path = this.parseStringLiteral().value as string;
    const imports: ImportDeclaration["imports"] = [];
    if (this.is("From")) {
      this.advance();
      while (!this.done() && !this.is("Semicolon")) {
        if (this.is("Comma")) { this.advance(); continue; }
        if (this.is("Identifier")) {
          const name = this.advance().image;
          let alias: string | undefined;
          if (this.is("As")) {
            this.advance();
            alias = this.advance().image;
          }
          imports.push({ name, alias, location: this.location(start) });
        } else break;
      }
    }
    this.optional("Semicolon");
    return { kind: "import", path, imports, location: this.location(start) };
  }

  private parseExport(): ExportDeclaration {
    const start = this.current();
    this.expect("Export");
    const names: string[] = [];
    while (this.is("Identifier")) {
      names.push(this.advance().image);
      if (this.is("Comma")) this.advance();
      else break;
    }
    this.optional("Semicolon");
    return { kind: "export", names, location: this.location(start) };
  }

  private parseWorkflow(): WorkflowDeclaration {
    const start = this.current();
    this.expect("Workflow");
    const name = this.parseStringLiteral().value as string;
    this.expect("Version");
    const version = this.parseStringLiteral().value as string;

    const agents: AgentDeclaration[] = [];
    const gates: GateDeclaration[] = [];
    const tools: ToolDeclaration[] = [];
    const types: TypeDeclaration[] = [];
    const enums: EnumDeclaration[] = [];
    let description: string | undefined;
    let author: string | undefined;
    let tags: string[] = [];

    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      if (this.is("Agent")) agents.push(this.parseAgent());
      else if (this.is("Gate")) gates.push(this.parseGate());
      else if (this.is("Tool")) tools.push(this.parseTool());
      else if (this.is("TypeKw")) types.push(this.parseType());
      else if (this.is("Enum")) enums.push(this.parseEnum());
      else if (this.is("Description")) {
        this.advance(); this.optional("Colon"); description = this.parseStringLiteral().value as string;
      } else if (this.is("Identifier") && this.current().image === "author") {
        this.advance(); this.optional("Colon"); author = this.parseStringLiteral().value as string;
      } else if (this.is("Identifier") && this.current().image === "tags") {
        this.advance(); this.optional("Colon");
        const expression = this.parseArray();
        tags = (expression as any).value ?? [];
      } else if (this.is("Pipeline")) break;
      else if (this.is("Verify")) break;
      else if (this.is("Observe")) break;
      else this.advance();
    }

    const pipeline = this.is("Pipeline") ? this.parsePipelineBlock() : this.emptySequential(start);
    this.separators();
    const verification = this.is("Verify") ? this.parseVerificationBlock() : { properties: [], location: this.location(start) };
    this.separators();
    const observation = this.is("Observe") ? this.parseObservationBlock() : { hooks: [], location: this.location(start) };
    this.optional("RBrace");

    return {
      kind: "workflow",
      name,
      version,
      metadata: { description, author, tags, location: this.location(start) },
      agents, gates, tools, types, enums,
      pipeline,
      verification,
      observation,
      location: this.location(start),
    };
  }

  private parseGate(): GateDeclaration {
    const start = this.current();
    this.expect("Gate");
    const name = this.parseIdentifierName();
    let accepts: Expression | undefined;
    let requiresEvidence: Expression[] = [];
    let rejectsIf: Expression | undefined;
    let onFailure: string | undefined;

    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const property = this.advance().image;
      this.optional("Colon");
      if (property === "accepts") accepts = this.parseExpression();
      else if (property === "requires_evidence") requiresEvidence = this.parseArrayElements();
      else if (property === "rejects_if") rejectsIf = this.parseExpression();
      else if (property === "on_failure") {
        const value = this.parseExpression();
        onFailure = value.kind === "variable" ? value.name : value.kind === "literal" ? String(value.value) : undefined;
      } else {
        this.parseExpression();
      }
      this.separators();
    }
    this.optional("RBrace");

    if (!accepts) throw new Error(`Gate '${name}' must define accepts`);
    return {
      kind: "gate",
      name,
      accepts,
      requiresEvidence,
      rejectsIf,
      onFailure,
      location: this.location(start),
    };
  }

  private parseAgent(): AgentDeclaration {
    const start = this.current();
    this.expect("Agent");
    const name = this.parseIdentifierName();
    const config: any = { tools: [], requires: [], ensures: [] };
    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const key = this.current().image;
      this.advance();
      this.optional("Colon");
      if (key === "model") config.model = this.parseExpression();
      else if (key === "temperature") config.temperature = this.parseExpression();
      else if (key === "system") config.system = this.parseExpression();
      else if (key === "tools") config.tools = this.parseArrayElements();
      else if (key === "requires") config.requires = this.parseArrayElements();
      else if (key === "ensures") config.ensures = this.parseArrayElements();
      else if (key === "timeout") config.timeout = this.parseExpression();
      else if (key === "memory") config.memory = this.parseMemoryConfig();
      else if (key === "retries") config.retries = this.parseRetryPolicy();
      else this.parseExpression();
      this.separators();
    }
    this.optional("RBrace");
    return { kind: "agent", name, config, location: this.location(start) };
  }

  private parseMemoryConfig(): any {
    let type: "conversation" | "summary" | "vector" | "hybrid" = "conversation";
    let maxTokens: Expression | undefined;
    let ttl: Expression | undefined;
    const start = this.current();
    if (this.is("LBrace")) {
      this.advance();
      while (!this.done() && !this.is("RBrace")) {
        this.separators();
        if (this.is("RBrace")) break;
        const key = this.advance().image;
        this.optional("Colon");
        if (key === "type") type = this.parseStringLiteral().value as any;
        else if (key === "max_tokens") maxTokens = this.parseExpression();
        else if (key === "ttl") ttl = this.parseExpression();
        else this.parseExpression();
        this.separators();
      }
      this.optional("RBrace");
    }
    return { type, maxTokens, ttl, location: this.location(start) };
  }

  private parseRetryPolicy(): any {
    let maxAttempts: Expression = this.literalNumber(0);
    let backoff: Expression = this.literalDuration("1s");
    const onErrors: Expression[] = [];
    const start = this.current();
    if (this.is("LBrace")) {
      this.advance();
      while (!this.done() && !this.is("RBrace")) {
        this.separators();
        if (this.is("RBrace")) break;
        const key = this.advance().image;
        this.optional("Colon");
        if (key === "max_attempts") maxAttempts = this.parseExpression();
        else if (key === "backoff") backoff = this.parseExpression();
        else if (key === "on_errors") onErrors.push(...this.parseArrayElements());
        else this.parseExpression();
        this.separators();
      }
      this.optional("RBrace");
    }
    return { maxAttempts, backoff, onErrors, location: this.location(start) };
  }

  private parseTool(): ToolDeclaration {
    const start = this.current();
    this.expect("Tool");
    const name = this.parseIdentifierName();
    const config: any = { type: "builtin", schema: this.literalJson({}), description: this.literalString("") };
    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const key = this.current().image;
      this.advance(); this.optional("Colon");
      if (key === "type") config.type = this.parseStringLiteral().value;
      else if (key === "schema") config.schema = this.parseObjectOrExpression();
      else if (key === "description") config.description = this.parseExpression();
      else if (key === "endpoint") config.endpoint = this.parseExpression();
      else if (key === "method") config.method = this.parseExpression();
      else if (key === "implementation") config.implementation = this.parseExpression();
      else if (key === "auth") config.auth = this.parseAuthConfig();
      else this.parseExpression();
      this.separators();
    }
    this.optional("RBrace");
    return { kind: "tool", name, config, location: this.location(start) };
  }

  private parseAuthConfig(): any {
    const start = this.current();
    let type: "bearer" | "apiKey" | "basic" | "oauth" = "bearer";
    let token: Expression | undefined;
    let header: Expression | undefined;
    if (this.is("LBrace")) {
      this.advance();
      while (!this.done() && !this.is("RBrace")) {
        this.separators();
        if (this.is("RBrace")) break;
        const key = this.advance().image;
        this.optional("Colon");
        if (key === "type") type = this.parseStringLiteral().value as any;
        else if (key === "token") token = this.parseExpression();
        else if (key === "header") header = this.parseExpression();
        else this.parseExpression();
        this.separators();
      }
      this.optional("RBrace");
    }
    return { type, token, header, location: this.location(start) };
  }

  private parseObjectOrExpression(): Expression {
    if (this.is("LBrace")) return this.parseObject();
    return this.parseExpression();
  }

  private parseObject(): LiteralExpression {
    const start = this.current();
    const value: Record<string, any> = {};
    this.advance();
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const key = this.advance().image;
      this.optional("Colon");
      if (this.is("LBrace")) value[key] = (this.parseObject() as any).value;
      else if (this.is("LBracket")) value[key] = (this.parseArray() as any).value;
      else if (this.is("StringLiteral")) value[key] = this.parseStringLiteral().value;
      else if (this.is("NumberLiteral")) value[key] = this.parseNumberLiteral().value;
      else if (this.is("BooleanLiteral")) value[key] = (this.parseExpression() as any).value;
      else value[key] = this.parseExpression();
      this.optional("Comma");
      this.optional("Semicolon");
    }
    this.optional("RBrace");
    return this.literalJson(value, this.location(start));
  }

  private parseType(): TypeDeclaration {
    const start = this.current();
    this.expect("TypeKw");
    const name = this.parseIdentifierName();
    const fields: TypeDeclaration["fields"] = [];
    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const fieldStart = this.current();
      const fieldName = this.advance().image;
      this.optional("Colon");
      let optional = this.is("Optional");
      let type = this.parseTypeReference();
      if (this.is("Optional")) { optional = true; this.advance(); }
      fields.push({ name: fieldName, type, optional, location: this.location(fieldStart) });
      this.optional("Comma"); this.optional("Semicolon");
    }
    this.optional("RBrace");
    return { kind: "type", name, fields, location: this.location(start) };
  }

  private parseTypeReference(): TypeReference {
    const start = this.current();
    const name = this.advance().image;
    let optional = false;
    if (this.is("Optional")) { optional = true; this.advance(); }
    const location = this.location(start);
    const primitive = ["string", "int", "float", "bool", "duration", "currency", "json"].includes(name);
    if (optional) return { kind: "optional", elementType: primitive ? { kind: "primitive", name: name as any, location } : { kind: "custom", name, location }, location };
    return primitive ? { kind: "primitive", name: name as any, location } : { kind: "custom", name, location };
  }

  private parseEnum(): EnumDeclaration {
    const start = this.current();
    this.expect("Enum");
    const name = this.parseIdentifierName();
    const variants: EnumDeclaration["variants"] = [];
    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const variantStart = this.current();
      const variantName = this.advance().image;
      let value: Expression | undefined;
      if (this.is("Assign")) { this.advance(); value = this.parseExpression(); }
      variants.push({ name: variantName, value, location: this.location(variantStart) });
      this.optional("Comma"); this.optional("Semicolon");
    }
    this.optional("RBrace");
    return { kind: "enum", name, variants, location: this.location(start) };
  }

  private parsePipelineBlock(): PipelineBlock {
    const start = this.current();
    this.expect("Pipeline");
    this.expect("LBrace");
    const steps: PipelineStepOrBlock[] = [];
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      if (this.is("Step")) steps.push(this.parseStep());
      else if (this.is("Parallel")) steps.push(this.parseParallel());
      else if (this.is("Branch")) steps.push(this.parseBranch());
      else if (this.is("Loop")) steps.push(this.parseLoop());
      else if (this.is("Human")) steps.push(this.parseHuman());
      else this.advance();
      this.separators();
    }
    this.optional("RBrace");
    return { kind: "sequential", steps, location: this.location(start) };
  }

  private parseStep(): PipelineStep {
    const start = this.current();
    this.expect("Step");
    const name = this.parseIdentifierName();
    this.optional("Assign");
    const agent = this.parseIdentifierName();
    const args: Record<string, Expression> = {};
    if (this.is("LParen")) {
      this.advance();
      while (!this.done() && !this.is("RParen")) {
        this.separators();
        if (this.is("RParen")) break;
        if (this.is("Identifier") && this.peek()?.tokenType.name === "Colon") {
          const key = this.advance().image;
          this.advance();
          args[key] = this.parseExpression();
        } else {
          args[`$${Object.keys(args).length}`] = this.parseExpression();
        }
        this.optional("Comma");
      }
      this.optional("RParen");
    }
    this.optional("Semicolon");
    return { kind: "step", name, agent, arguments: args, location: this.location(start) };
  }

  private parseParallel(): ParallelPipeline {
    const start = this.current();
    this.expect("Parallel"); this.expect("LBrace");
    const steps: PipelineStepOrBlock[] = [];
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      if (this.is("Step")) steps.push(this.parseStep());
      else if (this.is("Parallel")) steps.push(this.parseParallel());
      else if (this.is("Branch")) steps.push(this.parseBranch());
      else if (this.is("Loop")) steps.push(this.parseLoop());
      else if (this.is("Human")) steps.push(this.parseHuman());
      else this.advance();
    }
    this.optional("RBrace");
    return { kind: "parallel", steps, location: this.location(start) };
  }

  private parseBranch(): BranchPipeline {
    const start = this.current();
    this.expect("Branch"); this.expect("On");
    const condition = this.parseExpression();
    this.expect("LBrace");
    const branches: BranchPipeline["branches"] = [];
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const branchStart = this.current();
      if (this.is("When")) {
        this.advance();
        const test = this.parseExpression();
        this.expect("Arrow");
        const pipeline = this.parseInlinePipeline();
        branches.push({ condition: test, pipeline, location: this.location(branchStart) });
      } else if (this.is("Else")) {
        this.advance();
        this.expect("Arrow");
        const pipeline = this.parseInlinePipeline();
        branches.push({ condition: this.literalBoolean(false, this.location(branchStart)), pipeline, location: this.location(branchStart) });
      } else this.advance();
      this.optional("Semicolon");
    }
    this.optional("RBrace");
    return { kind: "branch", condition, branches, location: this.location(start) };
  }

  private parseInlinePipeline(): PipelineBlock {
    const start = this.current();
    if (this.is("Step")) return { kind: "sequential", steps: [this.parseStep()], location: this.location(start) };
    const agent = this.parseIdentifierName();
    const args: Record<string, Expression> = {};
    if (this.is("LParen")) {
      this.advance();
      while (!this.done() && !this.is("RParen")) {
        if (this.is("Identifier")) {
          const key = this.advance().image; this.optional("Colon"); args[key] = this.parseExpression();
          this.optional("Comma");
        } else break;
      }
      this.optional("RParen");
    }
    return { kind: "sequential", steps: [{ kind: "step", name: agent, agent, arguments: args, location: this.location(start) }], location: this.location(start) };
  }

  private parseLoop(): LoopPipeline {
    const start = this.current();
    this.expect("Loop"); this.expect("Max");
    const maxIterations = this.parseExpression();
    this.expect("While");
    const condition = this.parseExpression();
    this.expect("LBrace");
    const steps: PipelineStepOrBlock[] = [];
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      if (this.is("Step")) steps.push(this.parseStep());
      else this.advance();
    }
    this.optional("RBrace");
    return { kind: "loop", maxIterations, condition, body: { kind: "sequential", steps, location: this.location(start) }, location: this.location(start) };
  }

  private parseHuman(): HumanPipeline {
    const start = this.current();
    this.expect("Human");
    const name = this.parseIdentifierName();
    let prompt: Expression = this.literalString("");
    let options: Expression[] = [];
    let timeout: Expression = this.literalDuration("30s");
    let fallback: PipelineBlock | undefined;
    this.expect("LBrace");
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const key = this.advance().image;
      this.optional("Colon");
      if (key === "prompt") prompt = this.parseExpression();
      else if (key === "options") options = this.parseArrayElements();
      else if (key === "timeout") timeout = this.parseExpression();
      else if (key === "fallback") fallback = this.parseInlinePipeline();
      else this.parseExpression();
      this.separators();
    }
    this.optional("RBrace");
    return { kind: "human", name, prompt, options, timeout, fallback, location: this.location(start) };
  }

  private parseVerificationBlock(): VerificationBlock {
    const start = this.current();
    this.expect("Verify"); this.expect("LBrace");
    const properties: VerificationProperty[] = [];
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const propStart = this.current();
      if (this.is("Invariant")) {
        this.advance();
        const label = this.parseStringLiteral().value as string;
        this.optional("Colon");
        properties.push({ name: "invariant", value: this.parseExpression(), location: this.location(propStart) });
      } else {
        const name = this.advance().image;
        this.optional("Colon");
        properties.push({ name, value: this.parseExpression(), location: this.location(propStart) });
      }
      this.optional("Semicolon");
    }
    this.optional("RBrace");
    return { properties, location: this.location(start) };
  }

  private parseObservationBlock(): ObservationBlock {
    const start = this.current();
    this.expect("Observe"); this.expect("LBrace");
    const hooks: ObservationHook[] = [];
    while (!this.done() && !this.is("RBrace")) {
      this.separators();
      if (this.is("RBrace")) break;
      const hookStart = this.current();
      const event = this.advance().image as ObservationHook["event"];
      this.optional("Colon");
      hooks.push({ event, action: this.parseExpression(), location: this.location(hookStart) });
      this.optional("Semicolon");
    }
    this.optional("RBrace");
    return { hooks, location: this.location(start) };
  }

  private parseArrayElements(): Expression[] {
    if (!this.is("LBracket")) return [];
    const array = this.parseArray();
    return ((array as any).value ?? []) as Expression[];
  }

  private parseArray(): LiteralExpression {
    const start = this.current();
    const values: Expression[] = [];
    this.expect("LBracket");
    while (!this.done() && !this.is("RBracket")) {
      this.separators();
      if (this.is("RBracket")) break;
      values.push(this.parseExpression());
      this.optional("Comma"); this.optional("Semicolon");
    }
    this.optional("RBracket");
    return this.literalJson(values, this.location(start));
  }

  private parseExpression(): Expression {
    return this.parseNullish();
  }

  private parseNullish(): Expression {
    let left = this.parseOr();
    while (this.is("NullishCoalesce")) {
      const start = this.current();
      this.advance();
      left = { kind: "binary", operator: "??", left, right: this.parseOr(), location: this.location(start) };
    }
    return left;
  }

  private parseOr(): Expression {
    let left = this.parseAnd();
    while (this.is("Or") || this.is("DoublePipe")) {
      const start = this.current(); this.advance();
      left = { kind: "binary", operator: "or", left, right: this.parseAnd(), location: this.location(start) };
    }
    return left;
  }

  private parseAnd(): Expression {
    let left = this.parseEquality();
    while (this.is("And")) {
      const start = this.current(); this.advance();
      left = { kind: "binary", operator: "and", left, right: this.parseEquality(), location: this.location(start) };
    }
    return left;
  }

  private parseEquality(): Expression {
    let left = this.parseComparison();
    while (this.is("Eq") || this.is("Neq")) {
      const operator = this.current().image as "==" | "!=";
      const start = this.current(); this.advance();
      left = { kind: "binary", operator, left, right: this.parseComparison(), location: this.location(start) };
    }
    return left;
  }

  private parseComparison(): Expression {
    let left = this.parseAdditive();
    while (["Lt", "Gt", "Lte", "Gte", "In"].some(name => this.is(name))) {
      const start = this.current();
      const operator = this.current().image as "<" | ">" | "<=" | ">=" | "in";
      this.advance();
      left = { kind: "binary", operator, left, right: this.parseAdditive(), location: this.location(start) };
    }
    return left;
  }

  private parseAdditive(): Expression {
    let left = this.parseMultiplicative();
    while (this.is("Plus") || this.is("Minus")) {
      const start = this.current();
      const operator = this.current().image as "+" | "-";
      this.advance();
      left = { kind: "binary", operator, left, right: this.parseMultiplicative(), location: this.location(start) };
    }
    return left;
  }

  private parseMultiplicative(): Expression {
    let left = this.parseUnary();
    while (this.is("Star") || this.is("Slash") || this.is("Percent")) {
      const start = this.current();
      const operator = this.current().image as "*" | "/" | "%";
      this.advance();
      left = { kind: "binary", operator, left, right: this.parseUnary(), location: this.location(start) };
    }
    return left;
  }

  private parseUnary(): Expression {
    if (this.is("Minus") || this.is("Not")) {
      const start = this.current();
      const operator = this.current().image === "-" ? "-" : "not";
      this.advance();
      return { kind: "unary", operator, operand: this.parseUnary(), location: this.location(start) } as UnaryExpression;
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expression {
    let expression = this.parsePrimary();
    while (!this.done()) {
      if (this.is("Dot") || this.is("QuestionDot")) {
        const start = this.current();
        const optional = this.is("QuestionDot");
        this.advance();
        const property = this.current().image;
        this.advance();
        expression = { kind: "member", object: expression, property, optional, location: this.location(start) } as MemberExpression;
      } else if (this.is("LBracket")) {
        const start = this.current();
        this.advance();
        const index = this.parseExpression();
        this.optional("RBracket");
        expression = { kind: "index", object: expression, index, location: this.location(start) } as IndexExpression;
      } else if (this.is("LParen")) {
        const start = this.current();
        this.advance();
        const args: Expression[] = [];
        while (!this.done() && !this.is("RParen")) {
          args.push(this.parseExpression());
          this.optional("Comma");
        }
        this.optional("RParen");
        expression = { kind: "call", callee: expression, arguments: args, location: this.location(start) } as CallExpression;
      } else break;
    }
    return expression;
  }

  private parsePrimary(): Expression {
    const token = this.current();
    if (!token || ["RBrace", "RBracket", "RParen", "Comma", "Semicolon"].includes(token.tokenType.name)) {
      return { kind: "literal", value: null, type: "json", location: dummyLocation(this.file) };
    }
    if (this.is("StringLiteral")) return this.parseStringLiteral();
    if (this.is("NumberLiteral")) return this.parseNumberLiteral();
    if (this.is("BooleanLiteral")) {
      const start = this.advance();
      return this.literalBoolean(start.image === "true", this.location(start));
    }
    if (this.is("DurationLiteral")) {
      const start = this.advance();
      return this.literalDuration(start.image, this.location(start));
    }
    if (this.is("CurrencyLiteral")) {
      const start = this.advance();
      return { kind: "literal", value: start.image, type: "currency", location: this.location(start) };
    }
    if (this.is("LParen")) {
      this.advance();
      const expression = this.parseExpression();
      this.optional("RParen");
      return expression;
    }
    if (this.is("LBracket")) return this.parseArray();
    if (this.is("LBrace")) return this.parseObject();

    if (token) {
      const start = this.advance();
      const name = start.image;
      return { kind: "variable", name, path: [name], location: this.location(start) } as VariableExpression;
    }

    return { kind: "literal", value: null, type: "json", location: dummyLocation(this.file) };
  }

  private parseStringLiteral(): LiteralExpression {
    const token = this.current();
    if (!this.is("StringLiteral")) return this.literalString("");
    this.advance();
    const raw = token.image;
    let value: string;
    try { value = JSON.parse(raw); } catch { value = raw.slice(1, -1); }
    return this.literalString(value, this.location(token));
  }

  private parseNumberLiteral(): LiteralExpression {
    const token = this.current();
    if (!this.is("NumberLiteral")) return this.literalNumber(0);
    this.advance();
    const value = Number(token.image);
    return this.literalNumber(value, this.location(token));
  }

  private parseIdentifierName(): string {
    const token = this.current();
    if (!token) return "";
    this.advance();
    return token.image;
  }

  private emptySequential(start: Token): PipelineBlock {
    return { kind: "sequential", steps: [], location: this.location(start) };
  }

  private literalString(value: string, location = dummyLocation(this.file)): LiteralExpression {
    return { kind: "literal", value, type: "string", location };
  }
  private literalNumber(value: number, location = dummyLocation(this.file)): LiteralExpression {
    return { kind: "literal", value, type: "float", location };
  }
  private literalBoolean(value: boolean, location = dummyLocation(this.file)): LiteralExpression {
    return { kind: "literal", value, type: "bool", location };
  }
  private literalDuration(value: string, location = dummyLocation(this.file)): LiteralExpression {
    return { kind: "literal", value, type: "duration", location };
  }
  private literalJson(value: any, location = dummyLocation(this.file)): LiteralExpression {
    return { kind: "literal", value, type: "json", location };
  }

  private separators(): void {
    while (!this.done() && (this.is("Comma") || this.is("Semicolon"))) this.advance();
  }

  private is(name: string): boolean {
    return !!this.current() && this.current().tokenType.name === name;
  }

  private optional(name: string): boolean {
    if (this.is(name)) { this.advance(); return true; }
    return false;
  }

  private expect(name: string): Token {
    const token = this.current();
    if (!token || token.tokenType.name !== name) {
      throw new Error(`Expected ${name}, found ${token?.image ?? "EOF"}`);
    }
    this.index++;
    return token;
  }

  private advance(): Token {
    const token = this.current();
    if (token) this.index++;
    return token as Token;
  }

  private current(): Token {
    return this.tokens[this.index] as Token;
  }

  private peek(): Token | undefined {
    return this.tokens[this.index + 1];
  }

  private done(): boolean {
    return this.index >= this.tokens.length;
  }

  private location(token: Token): SourceLocation {
    return token ? tokenToLocation(token, this.file) : dummyLocation(this.file);
  }
}
export function parse(code: string, file = "<input>"): { ast: Program | null; errors: ParseError[] } {
  const { tokens, errors: lexErrors } = tokenize(code, file);
  if (lexErrors.length > 0) {
    return {
      ast: null,
      errors: lexErrors.map((error: any) => ({
        message: error.message,
        line: error.line,
        column: error.column,
        offset: error.offset,
        length: error.length,
        file,
      })),
    };
  }

  try {
    const ast = new Parser(tokens as Token[], file).parse();
    return { ast, errors: [] };
  } catch (error) {
    return {
      ast: null,
      errors: [{
        message: error instanceof Error ? error.message : String(error),
        line: 1,
        column: 1,
        offset: 0,
        length: 1,
        file,
      }],
    };
  }
}
