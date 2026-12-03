/**
 * Nexus DSL - Lexer
 * Tokenizes Nexus source code using Chevrotain
 */

import { createToken, Lexer, TokenType } from "chevrotain";
import { SourceLocation, Position } from "../ast/types";

export type { TokenType } from "chevrotain";

// ============================================================================
// Token Definitions
// ============================================================================

// Keywords (longer patterns first to avoid prefix conflicts)
export const Workflow = createToken({ name: "Workflow", pattern: /workflow/ });
export const Version = createToken({ name: "Version", pattern: /version/ });
export const Agent = createToken({ name: "Agent", pattern: /agent/ });
export const Gate = createToken({ name: "Gate", pattern: /gate\b/ });
export const Accepts = createToken({ name: "Accepts", pattern: /accepts\b/ });
export const RequiresEvidence = createToken({ name: "RequiresEvidence", pattern: /requires_evidence\b/ });
export const RejectsIf = createToken({ name: "RejectsIf", pattern: /rejects_if\b/ });
export const Tools = createToken({ name: "Tools", pattern: /tools/ });
export const Tool = createToken({ name: "Tool", pattern: /tool/ });
export const TypeKw = createToken({ name: "TypeKw", pattern: /type/ });
export const Enum = createToken({ name: "Enum", pattern: /enum/ });
export const Pattern = createToken({ name: "Pattern", pattern: /pattern/ });
export const Import = createToken({ name: "Import", pattern: /import/ });
export const Export = createToken({ name: "Export", pattern: /export/ });
export const From = createToken({ name: "From", pattern: /from/ });
export const As = createToken({ name: "As", pattern: /as/ });
export const Pipeline = createToken({ name: "Pipeline", pattern: /pipeline/ });
export const Step = createToken({ name: "Step", pattern: /step/ });
export const Parallel = createToken({ name: "Parallel", pattern: /parallel/ });
export const Branch = createToken({ name: "Branch", pattern: /branch/ });
export const When = createToken({ name: "When", pattern: /when/ });
export const Else = createToken({ name: "Else", pattern: /else/ });
export const Loop = createToken({ name: "Loop", pattern: /loop/ });
export const While = createToken({ name: "While", pattern: /while/ });
export const MaxAttempts = createToken({ name: "MaxAttempts", pattern: /max_attempts/ });
export const MaxIterations = createToken({ name: "MaxIterations", pattern: /max_iterations/ });
export const Max = createToken({ name: "Max", pattern: /max/ });
export const Human = createToken({ name: "Human", pattern: /human\b/ });
export const Verify = createToken({ name: "Verify", pattern: /verify/ });
export const Observe = createToken({ name: "Observe", pattern: /observe/ });
export const Invariant = createToken({ name: "Invariant", pattern: /invariant/ });
export const OnErrors = createToken({ name: "OnErrors", pattern: /on_errors/ });
export const OnStepStart = createToken({ name: "OnStepStart", pattern: /on_step_start/ });
export const OnStepComplete = createToken({ name: "OnStepComplete", pattern: /on_step_complete/ });
export const OnStepFailure = createToken({ name: "OnStepFailure", pattern: /on_step_failure/ });
export const OnFailure = createToken({ name: "OnFailure", pattern: /on_failure/ });
export const OnWorkflowStart = createToken({ name: "OnWorkflowStart", pattern: /on_workflow_start/ });
export const OnWorkflowComplete = createToken({ name: "OnWorkflowComplete", pattern: /on_workflow_complete/ });
export const OnVerificationFailure = createToken({ name: "OnVerificationFailure", pattern: /on_verification_failure/ });
export const On = createToken({ name: "On", pattern: /on/ });
export const Requires = createToken({ name: "Requires", pattern: /requires/ });
export const Ensures = createToken({ name: "Ensures", pattern: /ensures/ });
export const Model = createToken({ name: "Model", pattern: /model/ });
export const Temperature = createToken({ name: "Temperature", pattern: /temperature/ });
export const System = createToken({ name: "System", pattern: /system/ });
export const Memory = createToken({ name: "Memory", pattern: /memory/ });
export const Timeout = createToken({ name: "Timeout", pattern: /timeout/ });
export const Retries = createToken({ name: "Retries", pattern: /retries/ });
export const Backoff = createToken({ name: "Backoff", pattern: /backoff/ });
export const Schema = createToken({ name: "Schema", pattern: /schema/ });
export const Description = createToken({ name: "Description", pattern: /description/ });
export const Endpoint = createToken({ name: "Endpoint", pattern: /endpoint/ });
export const Method = createToken({ name: "Method", pattern: /method/ });
export const Auth = createToken({ name: "Auth", pattern: /auth/ });
export const Implementation = createToken({ name: "Implementation", pattern: /implementation/ });
export const Optional = createToken({ name: "Optional", pattern: /\?/ });

// Literals
export const StringLiteral = createToken({
  name: "StringLiteral",
  pattern: /"(?:[^"\\]|\\.)*"/,
});
export const NumberLiteral = createToken({
  name: "NumberLiteral",
  pattern: /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/,
});
export const BooleanLiteral = createToken({
  name: "BooleanLiteral",
  pattern: /true|false/,
});
export const DurationLiteral = createToken({
  name: "DurationLiteral",
  pattern: /-?(?:\d+(?:\.\d+)?)(?:ms|s|m|h|d)/,
});
export const CurrencyLiteral = createToken({
  name: "CurrencyLiteral",
  pattern: /\$(?:\d+(?:\.\d+)?)/,
});

// Identifiers
export const Identifier = createToken({
  name: "Identifier",
  pattern: /[a-zA-Z_][a-zA-Z0-9_]*/,
});

// Operators
export const Plus = createToken({ name: "Plus", pattern: /\+/ });
export const Minus = createToken({ name: "Minus", pattern: /-/ });
export const Star = createToken({ name: "Star", pattern: /\*/ });
export const Slash = createToken({ name: "Slash", pattern: /\// });
export const Percent = createToken({ name: "Percent", pattern: /%/ });
export const Eq = createToken({ name: "Eq", pattern: /==/ });
export const Neq = createToken({ name: "Neq", pattern: /!=/ });
export const Lt = createToken({ name: "Lt", pattern: /</ });
export const Gt = createToken({ name: "Gt", pattern: />/ });
export const Lte = createToken({ name: "Lte", pattern: /<=/ });
export const Gte = createToken({ name: "Gte", pattern: />=/ });
export const And = createToken({ name: "And", pattern: /and/ });
export const Or = createToken({ name: "Or", pattern: /or/ });
export const Not = createToken({ name: "Not", pattern: /not/ });
export const In = createToken({ name: "In", pattern: /in\b/ });
export const NullishCoalesce = createToken({ name: "NullishCoalesce", pattern: /\?\?/ });
export const Arrow = createToken({ name: "Arrow", pattern: /->/ });
export const FatArrow = createToken({ name: "FatArrow", pattern: /=>/ });
export const Colon = createToken({ name: "Colon", pattern: /:/ });
export const Semicolon = createToken({ name: "Semicolon", pattern: /;/ });
export const Comma = createToken({ name: "Comma", pattern: /,/ });
export const Dot = createToken({ name: "Dot", pattern: /\./ });
export const QuestionDot = createToken({ name: "QuestionDot", pattern: /\?\./ });
export const Assign = createToken({ name: "Assign", pattern: /=/ });
export const Pipe = createToken({ name: "Pipe", pattern: /\|/ });
export const DoublePipe = createToken({ name: "DoublePipe", pattern: /\|\|/ });

// Brackets
export const LParen = createToken({ name: "LParen", pattern: /\(/ });
export const RParen = createToken({ name: "RParen", pattern: /\)/ });
export const LBrace = createToken({ name: "LBrace", pattern: /\{/ });
export const RBrace = createToken({ name: "RBrace", pattern: /\}/ });
export const LBracket = createToken({ name: "LBracket", pattern: /\[/ });
export const RBracket = createToken({ name: "RBracket", pattern: /\]/ });

// Comments & Whitespace
export const LineComment = createToken({
  name: "LineComment",
  pattern: /\/\/.*/,
  group: "comments",
});
export const BlockComment = createToken({
  name: "BlockComment",
  pattern: /\/\*[\s\S]*?\*\//,
  group: "comments",
});
export const WhiteSpace = createToken({
  name: "WhiteSpace",
  pattern: /\s+/,
  group: "whitespace",
});

// All tokens in order (keywords before identifiers)
export const allTokens = [
  WhiteSpace,
  LineComment,
  BlockComment,
  // Keywords (longer patterns first)
  Workflow,
  Version,
  Agent,
  Gate,
  Accepts,
  RequiresEvidence,
  RejectsIf,
  Tools,
  Tool,
  TypeKw,
  Enum,
  Pattern,
  Import,
  Export,
  From,
  As,
  Pipeline,
  Step,
  Parallel,
  Branch,
  When,
  Else,
  Loop,
  While,
  MaxAttempts,
  MaxIterations,
  Max,
  Human,
  Verify,
  Observe,
  Invariant,
  OnErrors,
  OnStepStart,
  OnStepComplete,
  OnStepFailure,
  OnFailure,
  OnWorkflowStart,
  OnWorkflowComplete,
  OnVerificationFailure,
  On,
  Requires,
  Ensures,
  Model,
  Temperature,
  System,
  Memory,
  Timeout,
  Retries,
  Backoff,
  Schema,
  Description,
  Endpoint,
  Method,
  Auth,
  Implementation,
  Optional,
  // Literals
  StringLiteral,
  DurationLiteral,
  CurrencyLiteral,
  NumberLiteral,
  BooleanLiteral,
  // Operators (longer first)
  NullishCoalesce,
  QuestionDot,
  Eq,
  Neq,
  Lte,
  Gte,
  Arrow,
  FatArrow,
  DoublePipe,
  Plus,
  Minus,
  Star,
  Slash,
  Percent,
  Lt,
  Gt,
  And,
  Or,
  Not,
  In,
  Colon,
  Semicolon,
  Comma,
  Dot,
  Assign,
  Pipe,
  // Brackets
  LParen,
  RParen,
  LBrace,
  RBrace,
  LBracket,
  RBracket,
  // Identifier last
  Identifier,
];

// ============================================================================
// Lexer Instance
// ============================================================================

export const lexer = new Lexer(allTokens, {
  positionTracking: "full",
  lineTerminatorCharacters: ["\n", "\r"],
});

// ============================================================================
// Token Utilities
// ============================================================================

export interface Token {
  tokenType: TokenType;
  tokenTypeIdx: number;
  image: string;
  startLine: number;
  endLine: number;
  startColumn: number;
  endColumn: number;
  startOffset: number;
  endOffset: number;
}

export function tokenToLocation(token: Token, file: string): SourceLocation {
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

export function tokenize(code: string, file = "<input>"): { tokens: Token[]; errors: any[] } {
  const result = lexer.tokenize(code);
  return {
    tokens: result.tokens as unknown as Token[],
    errors: result.errors,
  };
}

// ============================================================================
// All Token Types (for parser)
// ============================================================================

export const tokens = {
  // Keywords
  Workflow,
  Version,
  Agent,
  Gate,
  Accepts,
  RequiresEvidence,
  RejectsIf,
  Tools,
  Tool,
  TypeKw,
  Enum,
  Pattern,
  Import,
  Export,
  From,
  As,
  Pipeline,
  Step,
  Parallel,
  Branch,
  When,
  Else,
  Loop,
  While,
  MaxAttempts,
  Max,
  Human,
  Verify,
  Observe,
  Invariant,
  OnErrors,
  On,
  Requires,
  Ensures,
  Model,
  Temperature,
  System,
  Memory,
  Timeout,
  Retries,
  Backoff,
  Schema,
  Description,
  Endpoint,
  Method,
  Auth,
  Implementation,
  Optional,
  // Literals
  StringLiteral,
  NumberLiteral,
  BooleanLiteral,
  DurationLiteral,
  CurrencyLiteral,
  // Identifiers
  Identifier,
  // Operators
  Plus,
  Minus,
  Star,
  Slash,
  Percent,
  Eq,
  Neq,
  Lt,
  Gt,
  Lte,
  Gte,
  And,
  Or,
  Not,
  In,
  NullishCoalesce,
  QuestionDot,
  Arrow,
  FatArrow,
  Colon,
  Semicolon,
  Comma,
  Dot,
  Assign,
  Pipe,
  DoublePipe,
  // Brackets
  LParen,
  RParen,
  LBrace,
  RBrace,
  LBracket,
  RBracket,
};