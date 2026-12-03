/**
 * Nexus DSL - Parser
 * Parses Nexus source code into AST using Chevrotain 11
 */

import { EmbeddedActionsParser, TokenType } from "chevrotain";
import {
  allTokens,
  tokens,
  tokenize,
} from "./lexer";
import {
  Program,
  WorkflowDeclaration,
  AgentDeclaration,
  ToolDeclaration,
  TypeDeclaration,
  EnumDeclaration,
  PatternDeclaration,
  ImportDeclaration,
  ExportDeclaration,
  PipelineBlock,
  SequentialPipeline,
  ParallelPipeline,
  BranchPipeline,
  LoopPipeline,
  HumanPipeline,
  PipelineStep,
  PipelineStepOrBlock,
  VerificationBlock,
  VerificationProperty,
  ObservationBlock,
  ObservationHook,
  ObservationEvent,
  Expression,
  LiteralExpression,
  VariableExpression,
  BinaryExpression,
  UnaryExpression,
  CallExpression,
  MemberExpression,
  IndexExpression,
  LambdaExpression,
  MatchExpression,
  TernaryExpression,
  Parameter,
  MatchCase,
  TypeReference,
  SourceLocation,
  dummyLocation,
  Identifier,
  BinaryOperator,
} from "../ast/types";

// ============================================================================
// Parser Class
// ============================================================================

class NexusParser extends EmbeddedActionsParser {
  constructor() {
    super(allTokens, {
      recoveryEnabled: true,
      nodeLocationTracking: "full",
    });
    this.performSelfAnalysis();
  }

  // Entry point
  public parseProgram(): Program {
    const imports: ImportDeclaration[] = [];
    const exports: ExportDeclaration[] = [];
    const declarations: any[] = [];

    this.MANY(() => {
      return this.OR([
        { ALT: () => { imports.push(this.parseImport()); return true; } },
        { ALT: () => { exports.push(this.parseExport()); return true; } },
        { ALT: () => { declarations.push(this.parseDeclaration()); return true; } },
      ]);
    });

    return {
      kind: "program",
      imports,
      exports,
      declarations,
      location: this.getLocation(),
    };
  }

  // Declarations
  private parseDeclaration(): any {
    return this.OR([
      { ALT: () => this.parseWorkflow() },
      { ALT: () => this.parseAgent() },
      { ALT: () => this.parseTool() },
      { ALT: () => this.parseType() },
      { ALT: () => this.parseEnum() },
      { ALT: () => this.parsePattern() },
    ]);
  }

  private parseImport(): ImportDeclaration {
    this.CONSUME(tokens.Import);
    const path = this.parseStringLiteral();
    const imports: any[] = [];

    this.OPTION(() => {
      this.CONSUME(tokens.From);
      this.MANY_SEP({
        SEP: tokens.Comma,
        DEF: () => {
          const name = this.parseIdentifier();
          let alias: string | undefined;
          this.OPTION(() => {
            this.CONSUME(tokens.As);
            alias = this.parseIdentifier().name;
          });
          imports.push({ name, alias, location: this.getLocation() });
        },
      });
    });

    return {
      kind: "import",
      path: path.value as string,
      imports,
      location: this.getLocation(),
    };
  }

  private parseExport(): ExportDeclaration {
    this.CONSUME(tokens.Export);
    const names: string[] = [];
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => {
        names.push(this.parseIdentifier().name);
      },
    });
    return {
      kind: "export",
      names,
      location: this.getLocation(),
    };
  }

  // Workflow
  private parseWorkflow(): WorkflowDeclaration {
    this.CONSUME(tokens.Workflow);
    const name = this.parseStringLiteral().value as string;
    this.CONSUME(tokens.Version);
    const version = this.parseStringLiteral().value as string;

    const metadata = this.parseWorkflowMetadata();
    this.CONSUME(tokens.LBrace);

    const agents: AgentDeclaration[] = [];
    const tools: ToolDeclaration[] = [];
    const types: TypeDeclaration[] = [];
    const enums: EnumDeclaration[] = [];

    this.MANY(() => {
      return this.OR([
        { ALT: () => { agents.push(this.parseAgent()); return true; } },
        { ALT: () => { tools.push(this.parseTool()); return true; } },
        { ALT: () => { types.push(this.parseType()); return true; } },
        { ALT: () => { enums.push(this.parseEnum()); return true; } },
      ]);
    });

    const pipeline = this.parsePipelineBlock();
    const verification = this.parseVerificationBlock();
    const observation = this.parseObservationBlock();

    this.CONSUME(tokens.RBrace);

    return {
      kind: "workflow",
      name,
      version,
      metadata,
      agents,
      tools,
      types,
      enums,
      pipeline,
      verification,
      observation,
      location: this.getLocation(),
    };
  }

  private parseWorkflowMetadata() {
    const description = this.parseOptionalString();
    const author = this.parseOptionalString();
    const tags: string[] = [];
    return { description, author, tags, location: this.getLocation() };
  }

  // Agent
  private parseAgent(): AgentDeclaration {
    this.CONSUME(tokens.Agent);
    const name = this.parseIdentifier().name;
    this.CONSUME(tokens.LBrace);

    const config: any = {};

    this.MANY(() => {
      return this.OR([
        { ALT: () => { config.model = this.parseKeyValue(tokens.Model); return true; } },
        { ALT: () => { config.temperature = this.parseOptionalKeyValue(tokens.Temperature); return true; } },
        { ALT: () => { config.system = this.parseKeyValue(tokens.System); return true; } },
        { ALT: () => { config.tools = this.parseKeyValueArray(tokens.Tools); return true; } },
        { ALT: () => { config.requires = this.parseKeyValueArray(tokens.Requires); return true; } },
        { ALT: () => { config.ensures = this.parseKeyValueArray(tokens.Ensures); return true; } },
        { ALT: () => { config.memory = this.parseMemoryConfig(); return true; } },
        { ALT: () => { config.timeout = this.parseOptionalKeyValue(tokens.Timeout); return true; } },
        { ALT: () => { config.retries = this.parseRetryPolicy(); return true; } },
      ]);
    });

    this.CONSUME(tokens.RBrace);

    return {
      kind: "agent",
      name,
      config,
      location: this.getLocation(),
    };
  }

  private parseMemoryConfig() {
    this.CONSUME(tokens.Memory);
    this.CONSUME(tokens.Colon);
    this.CONSUME(tokens.LBrace);
    const config: any = {};
    this.MANY(() => {
      this.OR([
        { ALT: () => { config.type = this.parseKeyValue(tokens.TypeKw); } },
        { ALT: () => { config.maxTokens = this.parseOptionalKeyValue(tokens.Identifier); } },
        { ALT: () => { config.ttl = this.parseOptionalKeyValue(tokens.Identifier); } },
      ]);
    });
    this.CONSUME(tokens.RBrace);
    return config;
  }

  private parseRetryPolicy() {
    this.CONSUME(tokens.Retries);
    this.CONSUME(tokens.Colon);
    this.CONSUME(tokens.LBrace);
    const config: any = {};
    this.MANY(() => {
      this.OR([
        { ALT: () => { config.maxAttempts = this.parseKeyValue(tokens.MaxAttempts); } },
        { ALT: () => { config.backoff = this.parseKeyValue(tokens.Backoff); } },
        { ALT: () => { config.onErrors = this.parseOptionalKeyValueArray(tokens.OnErrors); } },
      ]);
    });
    this.CONSUME(tokens.RBrace);
    return config;
  }

  // Tool
  private parseTool(): ToolDeclaration {
    this.CONSUME(tokens.Tool);
    const name = this.parseIdentifier().name;
    this.CONSUME(tokens.LBrace);

    const config: any = {};

    this.MANY(() => {
      this.OR([
        { ALT: () => { config.type = this.parseKeyValue(tokens.TypeKw); } },
        { ALT: () => { config.schema = this.parseKeyValue(tokens.Schema); } },
        { ALT: () => { config.description = this.parseKeyValue(tokens.Description); } },
        { ALT: () => { config.endpoint = this.parseOptionalKeyValue(tokens.Endpoint); } },
        { ALT: () => { config.method = this.parseOptionalKeyValue(tokens.Method); } },
        { ALT: () => { config.auth = this.parseAuthConfig(); } },
        { ALT: () => { config.implementation = this.parseOptionalKeyValue(tokens.Implementation); } },
      ]);
    });

    this.CONSUME(tokens.RBrace);

    return {
      kind: "tool",
      name,
      config,
      location: this.getLocation(),
    };
  }

  private parseAuthConfig() {
    this.CONSUME(tokens.Auth);
    this.CONSUME(tokens.Colon);
    this.CONSUME(tokens.LBrace);
    const config: any = {};
    this.MANY(() => {
      this.OR([
        { ALT: () => { config.type = this.parseKeyValue(tokens.TypeKw); } },
        { ALT: () => { config.token = this.parseOptionalKeyValue(tokens.Identifier); } },
        { ALT: () => { config.header = this.parseOptionalKeyValue(tokens.Identifier); } },
      ]);
    });
    this.CONSUME(tokens.RBrace);
    return config;
  }

  // Type
  private parseType(): TypeDeclaration {
    this.CONSUME(tokens.TypeKw);
    const name = this.parseIdentifier().name;
    this.CONSUME(tokens.LBrace);

    const fields: any[] = [];
    this.MANY(() => {
      const fieldName = this.parseIdentifier().name;
      let optional = false;
      this.OPTION(() => this.CONSUME(tokens.Optional));
      this.CONSUME(tokens.Colon);
      const type = this.parseTypeReference();
      let description: Expression | undefined;
      this.OPTION(() => {
        this.CONSUME(tokens.Description);
        this.CONSUME(tokens.Colon);
        description = this.parseExpression();
      });
      this.OPTION(() => this.CONSUME(tokens.Comma));
      fields.push({ name: fieldName, type, optional, description, location: this.getLocation() });
    });

    this.CONSUME(tokens.RBrace);

    return {
      kind: "type",
      name,
      fields,
      location: this.getLocation(),
    };
  }

  // Enum
  private parseEnum(): EnumDeclaration {
    this.CONSUME(tokens.Enum);
    const name = this.parseIdentifier().name;
    this.CONSUME(tokens.LBrace);

    const variants: any[] = [];
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => {
        const variantName = this.parseIdentifier().name;
        let value: Expression | undefined;
        this.OPTION(() => {
          this.CONSUME(tokens.Assign);
          value = this.parseExpression();
        });
        variants.push({ name: variantName, value, location: this.getLocation() });
      },
    });

    this.OPTION(() => this.CONSUME(tokens.Comma));
    this.CONSUME(tokens.RBrace);

    return {
      kind: "enum",
      name,
      variants,
      location: this.getLocation(),
    };
  }

  // Pattern
  private parsePattern(): PatternDeclaration {
    this.CONSUME(tokens.Pattern);
    const name = this.parseIdentifier().name;
    const params = this.parseParameterList();
    this.CONSUME(tokens.Colon);
    const body = this.parsePipelineBlock();

    return {
      kind: "pattern",
      name,
      parameters: params,
      body,
      location: this.getLocation(),
    };
  }

  // Pipeline Blocks
  private parsePipelineBlock(): SequentialPipeline {
    this.CONSUME(tokens.Pipeline);
    this.CONSUME(tokens.LBrace);

    const steps: PipelineStepOrBlock[] = [];

    this.MANY(() => {
      this.OR([
        { ALT: () => steps.push(this.parseStep()) },
        { ALT: () => steps.push(this.parseParallelStep()) },
        { ALT: () => steps.push(this.parseBranchStep()) },
        { ALT: () => steps.push(this.parseLoopStep()) },
        { ALT: () => steps.push(this.parseHumanStep()) },
      ]);
    });

    this.CONSUME(tokens.RBrace);

    return {
      kind: "sequential",
      steps,
      location: this.getLocation(),
    };
  }

  private parseStep(): PipelineStep {
    this.CONSUME(tokens.Step);
    const name = this.parseIdentifier().name;
    this.CONSUME(tokens.Assign);
    const agent = this.parseIdentifier().name;
    this.CONSUME(tokens.LParen);

    const args: Record<string, Expression> = {};
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => {
        const key = this.parseIdentifier().name;
        this.CONSUME(tokens.Colon);
        const value = this.parseExpression();
        args[key] = value;
      },
    });

    this.CONSUME(tokens.RParen);
    this.OPTION(() => this.CONSUME(tokens.Comma));

    return {
      kind: "step" as const,
      name,
      agent,
      arguments: args,
      dependsOn: [],
      location: this.getLocation(),
    };
  }

  private parseParallelStep(): ParallelPipeline {
    this.CONSUME(tokens.Parallel);
    this.CONSUME(tokens.LBrace);
    const steps: PipelineStep[] = [];
    this.MANY(() => {
      steps.push(this.parseStep());
    });
    this.CONSUME(tokens.RBrace);
    this.OPTION(() => this.CONSUME(tokens.Comma));

    return {
      kind: "parallel",
      steps,
      location: this.getLocation(),
    };
  }

  private parseBranchStep(): BranchPipeline {
    this.CONSUME(tokens.Branch);
    this.CONSUME(tokens.On);
    const condition = this.parseExpression();
    this.CONSUME(tokens.LBrace);

    const branches: any[] = [];
    this.MANY(() => {
      this.CONSUME(tokens.When);
      const cond = this.parseExpression();
      this.CONSUME(tokens.Arrow);
      const pipeline = this.parsePipelineBlock();
      branches.push({ condition: cond, pipeline, location: this.getLocation() });
    });

    this.OPTION(() => {
      this.CONSUME(tokens.Else);
      this.CONSUME(tokens.Arrow);
      const pipeline = this.parsePipelineBlock();
      branches.push({ condition: null, pipeline, location: this.getLocation() });
    });

    this.CONSUME(tokens.RBrace);
    this.OPTION(() => this.CONSUME(tokens.Comma));

    return {
      kind: "branch",
      condition,
      branches,
      location: this.getLocation(),
    };
  }

  private parseLoopStep(): LoopPipeline {
    this.CONSUME(tokens.Loop);
    this.CONSUME(tokens.Max);
    const maxIterations = this.parseExpression();
    this.CONSUME(tokens.While);
    const condition = this.parseExpression();
    this.CONSUME(tokens.Colon);
    const body = this.parsePipelineBlock();
    this.OPTION(() => this.CONSUME(tokens.Comma));

    return {
      kind: "loop",
      maxIterations,
      condition,
      body,
      location: this.getLocation(),
    };
  }

  private parseHumanStep(): HumanPipeline {
    this.CONSUME(tokens.Human);
    const name = this.parseIdentifier().name;
    this.CONSUME(tokens.LBrace);

    const config: any = {};
    this.MANY(() => {
      this.OR([
        { ALT: () => { config.prompt = this.parseKeyValue(tokens.Identifier); } },
        { ALT: () => { config.options = this.parseKeyValueArray(tokens.Identifier); } },
        { ALT: () => { config.timeout = this.parseKeyValue(tokens.Timeout); } },
        { ALT: () => { config.fallback = this.parseKeyValue(tokens.Identifier); } },
      ]);
    });

    this.CONSUME(tokens.RBrace);
    this.OPTION(() => this.CONSUME(tokens.Comma));

    return {
      kind: "human",
      name,
      ...config,
      location: this.getLocation(),
    };
  }

  // Verification
  private parseVerificationBlock(): VerificationBlock {
    this.CONSUME(tokens.Verify);
    this.CONSUME(tokens.LBrace);

    const properties: VerificationProperty[] = [];
    this.MANY(() => {
      const name = this.parseIdentifier().name;
      this.CONSUME(tokens.Colon);
      const value = this.parseExpression();
      this.OPTION(() => this.CONSUME(tokens.Comma));
      properties.push({ name, value, location: this.getLocation() });
    });

    this.CONSUME(tokens.RBrace);

    return {
      properties,
      location: this.getLocation(),
    };
  }

  // Observation
  private parseObservationBlock(): ObservationBlock {
    this.CONSUME(tokens.Observe);
    this.CONSUME(tokens.LBrace);

    const hooks: ObservationHook[] = [];
    this.MANY(() => {
      const event = this.parseIdentifier().name as ObservationEvent;
      this.CONSUME(tokens.Colon);
      const action = this.parseExpression();
      this.OPTION(() => this.CONSUME(tokens.Comma));
      hooks.push({ event, action, location: this.getLocation() });
    });

    this.CONSUME(tokens.RBrace);

    return {
      hooks,
      location: this.getLocation(),
    };
  }

  // Expressions (Precedence climbing)
  private parseExpression(): Expression {
    return this.parseTernary();
  }

  private parseTernary(): Expression {
    const condition = this.parseNullishCoalesce();
    this.OPTION(() => {
      this.CONSUME(tokens.QuestionDot);
    });
    return condition;
  }

  private parseNullishCoalesce(): Expression {
    let left = this.parseLogicalOr();
    this.MANY(() => {
      this.CONSUME(tokens.NullishCoalesce);
      const right = this.parseLogicalOr();
      left = {
        kind: "binary",
        operator: "??",
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private parseLogicalOr(): Expression {
    let left = this.parseLogicalAnd();
    this.MANY(() => {
      this.CONSUME(tokens.Or);
      const right = this.parseLogicalAnd();
      left = {
        kind: "binary",
        operator: "or",
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private parseLogicalAnd(): Expression {
    let left = this.parseEquality();
    this.MANY(() => {
      this.CONSUME(tokens.And);
      const right = this.parseEquality();
      left = {
        kind: "binary",
        operator: "and",
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private parseEquality(): Expression {
    let left = this.parseComparison();
    this.MANY(() => {
      this.OR([
        { ALT: () => { this.CONSUME(tokens.Eq); } },
        { ALT: () => { this.CONSUME(tokens.Neq); } },
      ]);
      const right = this.parseComparison();
      // Determine operator from the consumed token
      const op = this.LA(0)?.tokenType === tokens.Eq ? "==" : "!=";
      left = {
        kind: "binary",
        operator: op,
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private getBinaryOperator(): BinaryOperator {
    const tokenType = this.LA(0)?.tokenType;
    if (tokenType === tokens.Plus) return "+";
    if (tokenType === tokens.Minus) return "-";
    if (tokenType === tokens.Star) return "*";
    if (tokenType === tokens.Slash) return "/";
    if (tokenType === tokens.Percent) return "%";
    if (tokenType === tokens.Eq) return "==";
    if (tokenType === tokens.Neq) return "!=";
    if (tokenType === tokens.Lt) return "<";
    if (tokenType === tokens.Gt) return ">";
    if (tokenType === tokens.Lte) return "<=";
    if (tokenType === tokens.Gte) return ">=";
    if (tokenType === tokens.And) return "and";
    if (tokenType === tokens.Or) return "or";
    if (tokenType === tokens.NullishCoalesce) return "??";
    return "+"; // default
  }

  private parseComparison(): Expression {
    let left = this.parseAdditive();
    this.MANY(() => {
      this.OR([
        { ALT: () => { this.CONSUME(tokens.Lt); } },
        { ALT: () => { this.CONSUME(tokens.Gt); } },
        { ALT: () => { this.CONSUME(tokens.Lte); } },
        { ALT: () => { this.CONSUME(tokens.Gte); } },
        { ALT: () => { this.CONSUME(tokens.Eq); } },
        { ALT: () => { this.CONSUME(tokens.Neq); } },
      ]);
      const right = this.parseAdditive();
      left = {
        kind: "binary",
        operator: this.getBinaryOperator(),
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private parseAdditive(): Expression {
    let left = this.parseMultiplicative();
    this.MANY(() => {
      this.OR([
        { ALT: () => { this.CONSUME(tokens.Plus); } },
        { ALT: () => { this.CONSUME(tokens.Minus); } },
      ]);
      const right = this.parseMultiplicative();
      left = {
        kind: "binary",
        operator: this.getBinaryOperator(),
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private parseMultiplicative(): Expression {
    let left = this.parseUnary();
    this.MANY(() => {
      this.OR([
        { ALT: () => { this.CONSUME(tokens.Star); } },
        { ALT: () => { this.CONSUME(tokens.Slash); } },
        { ALT: () => { this.CONSUME(tokens.Percent); } },
      ]);
      const right = this.parseUnary();
      left = {
        kind: "binary",
        operator: this.getBinaryOperator(),
        left,
        right,
        location: this.getLocation(),
      };
    });
    return left;
  }

  private parseUnary(): Expression {
    this.OR([
      { ALT: () => { this.CONSUME(tokens.Minus); return this.parseUnary(); } },
      { ALT: () => { this.CONSUME(tokens.Not); return this.parseUnary(); } },
      { ALT: () => { this.CONSUME(tokens.QuestionDot); return this.parseUnary(); } },
    ]);
    return this.parsePrimary();
  }

  private parsePrimary(): Expression {
    return this.OR([
      { ALT: () => this.parseLiteral() },
      { ALT: () => this.parseVariable() },
      { ALT: () => this.parseLambda() },
      { ALT: () => this.parseMatch() },
      { ALT: () => this.parseGrouped() },
      { ALT: () => this.parseArrayLiteral() },
      { ALT: () => this.parseObjectLiteral() },
    ]);
  }

  private parseGrouped(): Expression {
    this.CONSUME(tokens.LParen);
    const expr = this.parseExpression();
    this.CONSUME(tokens.RParen);
    return expr;
  }

  private parseLiteral(): Expression {
    return this.OR([
      { ALT: () => this.parseStringLiteral() },
      { ALT: () => this.parseNumberLiteral() },
      { ALT: () => this.parseBooleanLiteral() },
      { ALT: () => this.parseDurationLiteral() },
      { ALT: () => this.parseCurrencyLiteral() },
    ]);
  }

  private parseStringLiteral(): LiteralExpression {
    const token = this.CONSUME(tokens.StringLiteral);
    const value = token.image.slice(1, -1).replace(/\\"/g, '"');
    return {
      kind: "literal",
      value,
      type: "string",
      location: tokenToLocation(token, "<input>"),
    };
  }

  private parseNumberLiteral(): LiteralExpression {
    const token = this.CONSUME(tokens.NumberLiteral);
    const value = parseFloat(token.image);
    return {
      kind: "literal",
      value,
      type: Number.isInteger(value) ? "int" : "float",
      location: tokenToLocation(token, "<input>"),
    };
  }

  private parseBooleanLiteral(): LiteralExpression {
    const token = this.CONSUME(tokens.BooleanLiteral);
    return {
      kind: "literal",
      value: token.image === "true",
      type: "bool",
      location: tokenToLocation(token, "<input>"),
    };
  }

  private parseDurationLiteral(): LiteralExpression {
    const token = this.CONSUME(tokens.DurationLiteral);
    return {
      kind: "literal",
      value: token.image,
      type: "duration",
      location: tokenToLocation(token, "<input>"),
    };
  }

  private parseCurrencyLiteral(): LiteralExpression {
    const token = this.CONSUME(tokens.CurrencyLiteral);
    return {
      kind: "literal",
      value: token.image,
      type: "currency",
      location: tokenToLocation(token, "<input>"),
    };
  }

  private parseVariable(): VariableExpression {
    const token = this.CONSUME(tokens.Identifier);
    const path = [token.image];
    this.MANY(() => {
      this.OR([
        { ALT: () => { this.CONSUME(tokens.Dot); path.push(this.CONSUME(tokens.Identifier).image); } },
        { ALT: () => { this.CONSUME(tokens.QuestionDot); path.push(this.CONSUME(tokens.Identifier).image); } },
      ]);
    });
    return {
      kind: "variable",
      name: path[0]!,
      path,
      location: tokenToLocation(token, "<input>"),
    };
  }

  private parseLambda(): LambdaExpression {
    this.CONSUME(tokens.LParen);
    const params = this.parseParameterList();
    this.CONSUME(tokens.RParen);
    this.CONSUME(tokens.FatArrow);
    const body = this.parseExpression();
    return {
      kind: "lambda",
      parameters: params,
      body,
      location: this.getLocation(),
    };
  }

  private parseParameterList(): Parameter[] {
    const params: Parameter[] = [];
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => {
        const name = this.parseIdentifier().name;
        let type: TypeReference | undefined;
        this.OPTION(() => {
          this.CONSUME(tokens.Colon);
          type = this.parseTypeReference();
        });
        params.push({ name, type, location: this.getLocation() });
      },
    });
    return params;
  }

  private parseMatch(): VariableExpression {
    this.CONSUME(tokens.Identifier);
    return this.parseVariable();
  }

  private parseArrayLiteral(): CallExpression {
    this.CONSUME(tokens.LBracket);
    const elements: Expression[] = [];
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => elements.push(this.parseExpression()),
    });
    this.CONSUME(tokens.RBracket);
    return {
      kind: "call",
      callee: { kind: "variable", name: "array", path: ["array"], location: dummyLocation() },
      arguments: elements,
      location: this.getLocation(),
    };
  }

  private parseObjectLiteral(): LiteralExpression {
    this.CONSUME(tokens.LBrace);
    this.CONSUME(tokens.RBrace);
    return {
      kind: "literal",
      value: null,
      type: "json",
      location: this.getLocation(),
    };
  }

  // Type References
  private parseTypeReference(): TypeReference {
    const name = this.parseIdentifier().name;
    let type: TypeReference;
    switch (name) {
      case "string": type = { kind: "primitive", name: "string", location: this.getLocation() }; break;
      case "int": type = { kind: "primitive", name: "int", location: this.getLocation() }; break;
      case "float": type = { kind: "primitive", name: "float", location: this.getLocation() }; break;
      case "bool": type = { kind: "primitive", name: "bool", location: this.getLocation() }; break;
      case "duration": type = { kind: "primitive", name: "duration", location: this.getLocation() }; break;
      case "currency": type = { kind: "primitive", name: "currency", location: this.getLocation() }; break;
      case "json": type = { kind: "primitive", name: "json", location: this.getLocation() }; break;
      default: type = { kind: "custom", name, location: this.getLocation() };
    }
    this.OPTION(() => {
      this.CONSUME(tokens.LBracket);
      const elementType = this.parseTypeReference();
      this.CONSUME(tokens.RBracket);
      type = { kind: "array", elementType, location: this.getLocation() };
    });
    return type;
  }

  // Helpers
  private parseKeyValue(keyword: TokenType): Expression {
    this.CONSUME(keyword);
    this.CONSUME(tokens.Colon);
    return this.parseExpression();
  }

  private parseOptionalKeyValue(keyword: TokenType): Expression | undefined {
    this.CONSUME(keyword);
    this.CONSUME(tokens.Colon);
    return this.parseExpression();
  }

  private parseKeyValueArray(keyword: TokenType): Expression[] {
    this.CONSUME(keyword);
    this.CONSUME(tokens.Colon);
    this.CONSUME(tokens.LBracket);
    const elements: Expression[] = [];
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => elements.push(this.parseExpression()),
    });
    this.CONSUME(tokens.RBracket);
    return elements;
  }

  private parseOptionalKeyValueArray(keyword: TokenType): Expression[] {
    this.CONSUME(keyword);
    this.CONSUME(tokens.Colon);
    this.CONSUME(tokens.LBracket);
    const elements: Expression[] = [];
    this.MANY_SEP({
      SEP: tokens.Comma,
      DEF: () => elements.push(this.parseExpression()),
    });
    this.CONSUME(tokens.RBracket);
    return elements;
  }

  private parseIdentifier(): { name: string; image: string } {
    const token = this.CONSUME(tokens.Identifier);
    return { name: token.image, image: token.image };
  }

  private parseOptionalString(): string | undefined {
    let value: string | undefined;
    this.OPTION(() => {
      value = this.parseStringLiteral().value as string;
    });
    return value;
  }

  // Location tracking
  private getLocation(): SourceLocation {
    const token = this.LA(1) || this.LA(0);
    if (token) {
      return tokenToLocation(token, "<input>");
    }
    return dummyLocation();
  }
}

// ============================================================================
// Public API
// ============================================================================

export const parser = new NexusParser();

export function parse(code: string, file = "<input>"): { ast: Program | null; errors: any[] } {
  const { tokens, errors: lexErrors } = tokenize(code, file);
  if (lexErrors.length > 0) {
    return { ast: null, errors: lexErrors };
  }

  parser.input = tokens as any;
  const ast = parser.parseProgram();
  const parseErrors = parser.errors;

  return {
    ast: ast as Program,
    errors: [...lexErrors, ...parseErrors],
  };
}

// Export token types for external use
export type { TokenType } from "chevrotain";

// Helper function to convert Chevrotain token to SourceLocation
function tokenToLocation(token: any, file: string): SourceLocation {
  return {
    start: {
      line: token.startLine,
      column: token.startColumn,
      offset: token.startOffset,
    },
    end: {
      line: token.endLine,
      column: token.endColumn,
      offset: token.endOffset,
    },
    file,
  };
}