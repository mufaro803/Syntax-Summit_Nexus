/**
 * Nexus DSL - Abstract Syntax Tree Definitions
 * Core types representing the language structure
 */

// ============================================================================
// Source Location & Identification
// ============================================================================

export interface SourceLocation {
  start: Position;
  end: Position;
  file: string;
}

export interface GateDeclaration extends BaseDeclaration {
  kind: "gate";
  name: string;
  accepts: Expression;
  requiresEvidence: Expression[];
  rejectsIf?: Expression;
  onFailure?: string;
}

export interface Position {
  line: number;
  column: number;
  offset: number;
}

export interface Identifier {
  name: string;
  location: SourceLocation;
}

export function id(name: string, loc: SourceLocation): Identifier {
  return { name, location: loc };
}

// ============================================================================
// Base Types
// ============================================================================

export type PrimitiveType =
  | "string"
  | "int"
  | "float"
  | "bool"
  | "duration"
  | "currency"
  | "json";

export interface TypeReference {
  kind: "primitive" | "custom" | "array" | "optional" | "map";
  name?: string;           // for primitive/custom
  elementType?: TypeReference; // for array/optional
  keyType?: TypeReference;     // for map
  valueType?: TypeReference;   // for map
  location: SourceLocation;
}

export function primType(name: PrimitiveType, loc: SourceLocation): TypeReference {
  return { kind: "primitive", name, location: loc };
}

export function customType(name: string, loc: SourceLocation): TypeReference {
  return { kind: "custom", name, location: loc };
}

export function arrayType(element: TypeReference, loc: SourceLocation): TypeReference {
  return { kind: "array", elementType: element, location: loc };
}

export function optionalType(element: TypeReference, loc: SourceLocation): TypeReference {
  return { kind: "optional", elementType: element, location: loc };
}

export function mapType(key: TypeReference, value: TypeReference, loc: SourceLocation): TypeReference {
  return { kind: "map", keyType: key, valueType: value, location: loc };
}

// ============================================================================
// Expressions
// ============================================================================

export type Expression =
  | LiteralExpression
  | VariableExpression
  | BinaryExpression
  | UnaryExpression
  | CallExpression
  | MemberExpression
  | IndexExpression
  | LambdaExpression
  | MatchExpression
  | TernaryExpression
  | PipelineExpression;

export interface BaseExpression {
  location: SourceLocation;
}

export interface LiteralExpression extends BaseExpression {
  kind: "literal";
  value: string | number | boolean | null;
  type: PrimitiveType;
}

export interface VariableExpression extends BaseExpression {
  kind: "variable";
  name: string;
  path: string[];  // e.g., ["input", "ticket_id"]
}

export interface BinaryExpression extends BaseExpression {
  kind: "binary";
  operator: BinaryOperator;
  left: Expression;
  right: Expression;
}

export type BinaryOperator =
  | "+" | "-" | "*" | "/" | "%"
  | "==" | "!=" | "<" | ">" | "<=" | ">="
  | "and" | "or"
  | "??" | "in";  // nullish coalescing and membership

export interface UnaryExpression extends BaseExpression {
  kind: "unary";
  operator: UnaryOperator;
  operand: Expression;
}

export type UnaryOperator = "-" | "not" | "?";

export interface CallExpression extends BaseExpression {
  kind: "call";
  callee: Expression;
  arguments: Expression[];
  typeArguments?: TypeReference[];
}

export interface MemberExpression extends BaseExpression {
  kind: "member";
  object: Expression;
  property: string;
  optional: boolean;  // ?. operator
}

export interface IndexExpression extends BaseExpression {
  kind: "index";
  object: Expression;
  index: Expression;
}

export interface LambdaExpression extends BaseExpression {
  kind: "lambda";
  parameters: Parameter[];
  body: Expression;
  returnType?: TypeReference;
}

export interface Parameter {
  name: string;
  type?: TypeReference;
  location: SourceLocation;
}

export interface MatchExpression extends BaseExpression {
  kind: "match";
  subject: Expression;
  cases: MatchCase[];
}

export interface MatchCase {
  pattern: Pattern;
  guard?: Expression;
  body: Expression;
  location: SourceLocation;
}

export type Pattern =
  | LiteralPattern
  | IdentifierPattern
  | EnumPattern
  | WildcardPattern;

export interface LiteralPattern { kind: "literal"; value: string | number | boolean; }
export interface IdentifierPattern { kind: "identifier"; name: string; }
export interface EnumPattern { kind: "enum"; enumName: string; variant: string; }
export interface WildcardPattern { kind: "wildcard"; }

export interface TernaryExpression extends BaseExpression {
  kind: "ternary";
  condition: Expression;
  thenBranch: Expression;
  elseBranch: Expression;
}

export interface PipelineExpression extends BaseExpression {
  kind: "pipeline";
  stages: PipelineStage[];
}

export interface PipelineStage {
  name: string;
  agent: string;
  arguments: Record<string, Expression>;
  location: SourceLocation;
}

// ============================================================================
// Statements & Declarations
// ============================================================================

export type Statement =
  | WorkflowDeclaration
  | AgentDeclaration
  | GateDeclaration
  | ToolDeclaration
  | TypeDeclaration
  | EnumDeclaration
  | PatternDeclaration
  | ImportDeclaration
  | ExportDeclaration;

export interface BaseDeclaration {
  location: SourceLocation;
}

export interface WorkflowDeclaration extends BaseDeclaration {
  kind: "workflow";
  name: string;
  version: string;
  metadata: WorkflowMetadata;
  agents: AgentDeclaration[];
  gates: GateDeclaration[];
  tools: ToolDeclaration[];
  types: TypeDeclaration[];
  enums: EnumDeclaration[];
  pipeline: PipelineBlock;
  verification: VerificationBlock;
  observation: ObservationBlock;
}

export interface WorkflowMetadata {
  description?: string;
  author?: string;
  tags?: string[];
  location: SourceLocation;
}

export interface AgentDeclaration extends BaseDeclaration {
  kind: "agent";
  name: string;
  config: AgentConfig;
}

export interface AgentConfig {
  model: Expression;
  temperature?: Expression;
  system: Expression;
  tools: Expression[];  // array of tool references
  requires: Expression[];  // preconditions
  ensures: Expression[];   // postconditions
  memory?: MemoryConfig;
  timeout?: Expression;
  retries?: RetryPolicy;
}

export interface MemoryConfig {
  type: "conversation" | "summary" | "vector" | "hybrid";
  maxTokens?: Expression;
  ttl?: Expression;
  location: SourceLocation;
}

export interface RetryPolicy {
  maxAttempts: Expression;
  backoff: Expression;
  onErrors?: Expression[];
  location: SourceLocation;
}

export interface ToolDeclaration extends BaseDeclaration {
  kind: "tool";
  name: string;
  config: ToolConfig;
}

export interface ToolConfig {
  type: "function" | "http" | "builtin";
  schema: Expression;  // JSON schema expression
  description: Expression;
  endpoint?: Expression;
  method?: Expression;
  auth?: AuthConfig;
  implementation?: Expression;
}

export interface AuthConfig {
  type: "bearer" | "apiKey" | "basic" | "oauth";
  token?: Expression;
  header?: Expression;
  location: SourceLocation;
}

export interface TypeDeclaration extends BaseDeclaration {
  kind: "type";
  name: string;
  fields: TypeField[];
}

export interface TypeField {
  name: string;
  type: TypeReference;
  optional: boolean;
  description?: Expression;
  location: SourceLocation;
}

export interface EnumDeclaration extends BaseDeclaration {
  kind: "enum";
  name: string;
  variants: EnumVariant[];
}

export interface EnumVariant {
  name: string;
  value?: Expression;
  location: SourceLocation;
}

export interface PatternDeclaration extends BaseDeclaration {
  kind: "pattern";
  name: string;
  parameters: Parameter[];
  body: PipelineBlock;
}

export interface ImportDeclaration extends BaseDeclaration {
  kind: "import";
  path: string;
  imports: ImportSpecifier[];
}

export interface ImportSpecifier {
  name: string;
  alias?: string;
  location: SourceLocation;
}

export interface ExportDeclaration extends BaseDeclaration {
  kind: "export";
  names: string[];
}

// ============================================================================
// Pipeline Blocks
// ============================================================================

export type PipelineBlock =
  | SequentialPipeline
  | ParallelPipeline
  | BranchPipeline
  | LoopPipeline
  | HumanPipeline;

export type PipelineStepOrBlock =
  | PipelineStep
  | ParallelPipeline
  | BranchPipeline
  | LoopPipeline
  | HumanPipeline;

export interface SequentialPipeline {
  kind: "sequential";
  steps: PipelineStepOrBlock[];
  location: SourceLocation;
}

export interface ParallelPipeline {
  kind: "parallel";
  steps: PipelineStepOrBlock[];
  location: SourceLocation;
}

export interface BranchPipeline {
  kind: "branch";
  condition: Expression;
  branches: BranchCase[];
  location: SourceLocation;
}

export interface BranchCase {
  condition: Expression;
  pipeline: PipelineBlock;
  location: SourceLocation;
}

export interface LoopPipeline {
  kind: "loop";
  maxIterations: Expression;
  condition: Expression;
  body: PipelineBlock;
  location: SourceLocation;
}

export interface HumanPipeline {
  kind: "human";
  name: string;
  prompt: Expression;
  options: Expression[];
  timeout: Expression;
  fallback?: PipelineBlock;
  location: SourceLocation;
}

export interface PipelineStep {
  kind: "step";
  name: string;
  agent: string;
  arguments: Record<string, Expression>;
  dependsOn?: string[];
  location: SourceLocation;
}

// ============================================================================
// Verification Block
// ============================================================================

export interface VerificationBlock {
  properties: VerificationProperty[];
  location: SourceLocation;
}

export interface VerificationProperty {
  name: string;
  value: Expression;
  location: SourceLocation;
}

// Standard verification property names
export const VerificationPropertyNames = {
  TERMINATES_WITHIN: "terminates_within",
  MAX_ITERATIONS: "max_iterations",
  NO_DEADLOCK: "no_deadlock",
  NO_LIVELOCK: "no_livelock",
  ALL_PATHS_REACH: "all_paths_reach",
  CONFIDENCE_THRESHOLD: "confidence_threshold",
  COST_BUDGET: "cost_budget",
  LATENCY_BUDGET: "latency_budget",
  PII_SAFE: "pii_safe",
  NO_EXFILTRATION: "no_exfiltration",
  SANDBOX_EGRESS: "sandbox_egress",
  INVARIANT: "invariant",
} as const;

// ============================================================================
// Observation Block
// ============================================================================

export interface ObservationBlock {
  hooks: ObservationHook[];
  location: SourceLocation;
}

export interface ObservationHook {
  event: ObservationEvent;
  action: Expression;
  location: SourceLocation;
}

export type ObservationEvent =
  | "on_step_start"
  | "on_step_complete"
  | "on_step_failure"
  | "on_workflow_start"
  | "on_workflow_complete"
  | "on_verification_failure";

// ============================================================================
// Program
// ============================================================================

export interface Program {
  kind: "program";
  imports: ImportDeclaration[];
  exports: ExportDeclaration[];
  declarations: Statement[];
  location: SourceLocation;
}

// ============================================================================
// Utility Functions
// ============================================================================

export function createLocation(
  start: Position,
  end: Position,
  file: string
): SourceLocation {
  return { start, end, file };
}

export function dummyLocation(file = "<unknown>"): SourceLocation {
  return {
    start: { line: 0, column: 0, offset: 0 },
    end: { line: 0, column: 0, offset: 0 },
    file,
  };
}

// ============================================================================
// Visitor Pattern (for traversals)
// ============================================================================

export interface ASTVisitor<T> {
  visitProgram?(node: Program): T;
  visitWorkflow?(node: WorkflowDeclaration): T;
  visitAgent?(node: AgentDeclaration): T;
  visitTool?(node: ToolDeclaration): T;
  visitType?(node: TypeDeclaration): T;
  visitEnum?(node: EnumDeclaration): T;
  visitPattern?(node: PatternDeclaration): T;
  visitPipeline?(node: PipelineBlock): T;
  visitStep?(node: PipelineStep): T;
  visitVerification?(node: VerificationBlock): T;
  visitObservation?(node: ObservationBlock): T;
  visitExpression?(node: Expression): T;
  visitStatement?(node: Statement): T;
}

export function visit<T>(node: any, visitor: ASTVisitor<T>): T | undefined {
  if (!node || typeof node !== "object") return undefined;

  const kind = node.kind;
  if (!kind) return undefined;

  switch (kind) {
    case "workflow":
      return visitor.visitWorkflow?.(node);
    case "agent":
      return visitor.visitAgent?.(node);
    case "tool":
      return visitor.visitTool?.(node);
    case "type":
      return visitor.visitType?.(node);
    case "enum":
      return visitor.visitEnum?.(node);
    case "pattern":
      return visitor.visitPattern?.(node);
    case "sequential":
    case "parallel":
    case "branch":
    case "loop":
    case "human":
      return visitor.visitPipeline?.(node);
    case "verification":
      return visitor.visitVerification?.(node);
    case "observation":
      return visitor.visitObservation?.(node);
  }

  // For expressions, check if it has a kind that matches expression types
  if (isExpression(node)) {
    return visitor.visitExpression?.(node);
  }

  return visitor.visitStatement?.(node);
}

function isExpression(node: any): node is Expression {
  const exprKinds = [
    "literal",
    "variable",
    "binary",
    "unary",
    "call",
    "member",
    "index",
    "lambda",
    "match",
    "ternary",
    "pipeline",
  ];
  return exprKinds.includes(node.kind);
}