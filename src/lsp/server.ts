/**
 * Nexus DSL - Language Server Protocol Implementation
 * Provides IDE support: diagnostics, completions, hover, go-to-definition, etc.
 */

import {
  createConnection,
  TextDocuments,
  ProposedFeatures,
  InitializeParams,
  DidChangeConfigurationNotification,
  CompletionItem,
  CompletionItemKind,
  TextDocumentPositionParams,
  HoverParams,
  DefinitionParams,
  ReferenceParams,
  DocumentSymbolParams,
  CodeActionParams,
  Diagnostic,
  DiagnosticSeverity,
  Position,
  Range,
  TextEdit,
  WorkspaceEdit,
  TextDocumentSyncKind,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { parse } from "../parser";
import { Program, WorkflowDeclaration, AgentDeclaration, ToolDeclaration, TypeDeclaration, EnumDeclaration, PatternDeclaration, PipelineStep, SourceLocation, ImportDeclaration, ExportDeclaration, Statement } from "../ast/types";
import { VerificationEngine } from "../verifier";

// Type guard for declarations with name property
function hasName(decl: Statement): decl is WorkflowDeclaration | AgentDeclaration | ToolDeclaration | TypeDeclaration | EnumDeclaration | PatternDeclaration {
  return decl.kind !== "import" && decl.kind !== "export";
}

// ============================================================================
// Server Setup
// ============================================================================

const connection = createConnection(ProposedFeatures.all);
const documents: TextDocuments<TextDocument> = new TextDocuments(TextDocument);

let hasConfigurationCapability = false;
let hasWorkspaceFolderCapability = false;
let hasDiagnosticRelatedInformationCapability = false;

connection.onInitialize((params: InitializeParams) => {
  const capabilities = params.capabilities;

  hasConfigurationCapability = !!(
    capabilities.workspace && !!capabilities.workspace.configuration
  );
  hasWorkspaceFolderCapability = !!(
    capabilities.workspace && !!capabilities.workspace.workspaceFolders
  );
  hasDiagnosticRelatedInformationCapability = !!(
    capabilities.textDocument &&
    capabilities.textDocument.publishDiagnostics &&
    capabilities.textDocument.publishDiagnostics.relatedInformation
  );

  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Full,
      completionProvider: {
        resolveProvider: true,
        triggerCharacters: [".", ":", "@"],
      },
      hoverProvider: true,
      definitionProvider: true,
      referencesProvider: true,
      documentSymbolProvider: true,
      codeActionProvider: {
        codeActionKinds: ["quickfix", "refactor"],
      },
      workspace: {
        workspaceFolders: {
          supported: true,
        },
      },
    },
  };
});

connection.onInitialized(() => {
  if (hasConfigurationCapability) {
    connection.client.register(DidChangeConfigurationNotification.type, undefined);
  }
});

// ============================================================================
// Document Management
// ============================================================================

interface DocumentInfo {
  uri: string;
  version: number;
  ast: Program | null;
  parseErrors: any[];
  verificationResult: any;
}

const documentCache = new Map<string, DocumentInfo>();

documents.onDidChangeContent(change => {
  validateDocument(change.document);
});

async function validateDocument(textDocument: TextDocument): Promise<void> {
  const uri = textDocument.uri;
  const text = textDocument.getText();

  // Parse
  const { ast, errors } = parse(text, uri);

  // Store in cache
  documentCache.set(uri, {
    uri,
    version: textDocument.version,
    ast,
    parseErrors: errors,
    verificationResult: null,
  });

  // Run verification if AST is valid
  let diagnostics: Diagnostic[] = [];

  // Parse errors
  for (const error of errors) {
    diagnostics.push({
      severity: DiagnosticSeverity.Error,
      range: {
        start: { line: error.line - 1, character: error.column - 1 },
        end: { line: error.line - 1, character: error.column },
      },
      message: error.message,
      source: "nexus",
    });
  }

  // Verification diagnostics
  if (ast) {
    // Find workflows and verify
    for (const decl of ast.declarations) {
      if (decl.kind === "workflow") {
        const engine = new VerificationEngine(decl);
        const result = await engine.verify();

        for (const violation of result.violations) {
          const severity = violation.severity === "error" ? DiagnosticSeverity.Error :
                           violation.severity === "warning" ? DiagnosticSeverity.Warning :
                           DiagnosticSeverity.Information;

          diagnostics.push({
            severity,
            range: violation.location ? {
              start: { line: violation.location.start.line - 1, character: violation.location.start.column - 1 },
              end: { line: violation.location.end.line - 1, character: violation.location.end.column - 1 },
            } : { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
            message: `[${violation.property}] ${violation.message}`,
            source: "nexus-verifier",
            relatedInformation: violation.suggestion ? [{
              location: { uri, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } } },
              message: `Suggestion: ${violation.suggestion}`,
            }] : undefined,
          });
        }

        // Update cache
        const info = documentCache.get(uri);
        if (info) {
          info.verificationResult = result;
        }
      }
    }
  }

  connection.sendDiagnostics({ uri, diagnostics });
}

// ============================================================================
// Completion Provider
// ============================================================================

connection.onCompletion(
  async (params: TextDocumentPositionParams): Promise<CompletionItem[]> => {
    const doc = documents.get(params.textDocument.uri);
    if (!doc) return [];

    const info = documentCache.get(params.textDocument.uri);
    if (!info || !info.ast) return [];

    const items: CompletionItem[] = [];

    // Keywords
    const keywords = [
      { label: "workflow", kind: CompletionItemKind.Keyword, detail: "Define a workflow" },
      { label: "agent", kind: CompletionItemKind.Keyword, detail: "Define an agent" },
      { label: "tool", kind: CompletionItemKind.Keyword, detail: "Define a tool" },
      { label: "type", kind: CompletionItemKind.Keyword, detail: "Define a type" },
      { label: "enum", kind: CompletionItemKind.Keyword, detail: "Define an enum" },
      { label: "pattern", kind: CompletionItemKind.Keyword, detail: "Define a reusable pattern" },
      { label: "pipeline", kind: CompletionItemKind.Keyword, detail: "Define workflow pipeline" },
      { label: "step", kind: CompletionItemKind.Keyword, detail: "Define a pipeline step" },
      { label: "parallel", kind: CompletionItemKind.Keyword, detail: "Parallel execution block" },
      { label: "branch", kind: CompletionItemKind.Keyword, detail: "Conditional branching" },
      { label: "loop", kind: CompletionItemKind.Keyword, detail: "Loop with termination guarantee" },
      { label: "human", kind: CompletionItemKind.Keyword, detail: "Human-in-the-loop step" },
      { label: "verify", kind: CompletionItemKind.Keyword, detail: "Verification properties" },
      { label: "observe", kind: CompletionItemKind.Keyword, detail: "Observability hooks" },
      { label: "requires", kind: CompletionItemKind.Keyword, detail: "Agent preconditions" },
      { label: "ensures", kind: CompletionItemKind.Keyword, detail: "Agent postconditions" },
      { label: "model", kind: CompletionItemKind.Property, detail: "LLM model" },
      { label: "temperature", kind: CompletionItemKind.Property, detail: "Sampling temperature" },
      { label: "system", kind: CompletionItemKind.Property, detail: "System prompt" },
      { label: "tools", kind: CompletionItemKind.Property, detail: "Available tools" },
    ];

    for (const kw of keywords) {
      items.push({
        label: kw.label,
        kind: kw.kind,
        detail: kw.detail,
        documentation: kw.detail,
      });
    }

    // Agents
    for (const decl of info.ast.declarations) {
      if (decl.kind === "agent") {
        items.push({
          label: decl.name,
          kind: CompletionItemKind.Class,
          detail: `Agent: ${decl.name}`,
          documentation: `Model: ${getStringValue(decl.config.model)}`,
        });
      }
      if (decl.kind === "tool") {
        items.push({
          label: decl.name,
          kind: CompletionItemKind.Function,
          detail: `Tool: ${decl.name}`,
          documentation: getStringValue(decl.config.description),
        });
      }
      if (decl.kind === "type") {
        items.push({
          label: decl.name,
          kind: CompletionItemKind.Interface,
          detail: `Type: ${decl.name}`,
        });
      }
      if (decl.kind === "enum") {
        items.push({
          label: decl.name,
          kind: CompletionItemKind.Enum,
          detail: `Enum: ${decl.name}`,
        });
      }
    }

    // Verification properties
    const verifyProps = [
      "terminates_within", "max_iterations", "no_deadlock", "no_livelock",
      "all_paths_reach", "confidence_threshold", "cost_budget", "latency_budget",
      "pii_safe", "no_exfiltration", "sandbox_egress", "invariant"
    ];
    for (const prop of verifyProps) {
      items.push({
        label: prop,
        kind: CompletionItemKind.Property,
        detail: `Verification: ${prop}`,
      });
    }

    // Observation events
    const obsEvents = [
      "on_step_start", "on_step_complete", "on_step_failure",
      "on_workflow_start", "on_workflow_complete", "on_verification_failure"
    ];
    for (const event of obsEvents) {
      items.push({
        label: event,
        kind: CompletionItemKind.Event,
        detail: `Observation: ${event}`,
      });
    }

    return items;
  }
);

function getStringValue(expr: any): string {
  if (expr?.kind === "literal" && expr.type === "string") {
    return expr.value as string;
  }
  return "";
}

// ============================================================================
// Hover Provider
// ============================================================================

connection.onHover(
  async (params: HoverParams) => {
    const info = documentCache.get(params.textDocument.uri);
    if (!info || !info.ast) return null;

    const doc = documents.get(params.textDocument.uri);
    if (!doc) return null;

    const position = params.position;
    const line = doc.getText().split('\n')[position.line] || '';

    // Find what's at position
    // Simplified: return info about workflow/agent at cursor
    for (const decl of info.ast.declarations) {
      if (hasName(decl) && (decl.kind === "workflow" || decl.kind === "agent" || decl.kind === "tool")) {
        if (position.line >= (decl.location?.start.line || 0) - 1 &&
            position.line <= (decl.location?.end.line || 0) - 1) {
          return {
            contents: {
              kind: "markdown",
              value: `**${decl.kind.charAt(0).toUpperCase() + decl.kind.slice(1)}: ${decl.name}**\n\n${getDocumentation(decl)}`,
            },
          };
        }
      }
    }

    return null;
  }
);

function getDocumentation(decl: any): string {
  switch (decl.kind) {
    case "agent":
      return `Model: ${getStringValue(decl.config.model)}\nTemperature: ${getNumberValue(decl.config.temperature) || 0.7}\nTools: ${decl.config.tools?.join(", ") || "none"}`;
    case "tool":
      return `Type: ${getStringValue(decl.config.type)}\nDescription: ${getStringValue(decl.config.description)}`;
    case "workflow":
      return `Version: ${decl.version}\nAgents: ${decl.agents.length}\nTools: ${decl.tools.length}`;
    default:
      return "";
  }
}

function getNumberValue(expr: any): number {
  if (expr?.kind === "literal" && (expr.type === "int" || expr.type === "float")) {
    return expr.value as number;
  }
  return 0;
}

const doc = documents.get("")!; // placeholder

// ============================================================================
// Definition Provider
// ============================================================================

connection.onDefinition(
  async (params: DefinitionParams) => {
    const info = documentCache.get(params.textDocument.uri);
    if (!info || !info.ast) return null;

    const position = params.position;

    // Find symbol at position and return its definition location
    for (const decl of info.ast.declarations) {
      if (hasName(decl) && decl.location &&
          position.line >= decl.location.start.line - 1 &&
          position.line <= decl.location.end.line - 1) {
        return {
          uri: params.textDocument.uri,
          range: {
            start: { line: decl.location.start.line - 1, character: decl.location.start.column - 1 },
            end: { line: decl.location.start.line - 1, character: decl.location.start.column - 1 + decl.name.length },
          },
        };
      }
    }

    return null;
  }
);

// ============================================================================
// References Provider
// ============================================================================

connection.onReferences(
  async (params: ReferenceParams) => {
    const info = documentCache.get(params.textDocument.uri);
    if (!info || !info.ast) return [];

    const position = params.position;
    const locations: any[] = [];

    // Find symbol at position
    let targetName = "";
    for (const decl of info.ast.declarations) {
      if (hasName(decl) && decl.location &&
          position.line >= decl.location.start.line - 1 &&
          position.line <= decl.location.end.line - 1) {
        targetName = decl.name;
        break;
      }
    }

    if (!targetName) return [];

    // Find all references
    const text = documents.get(params.textDocument.uri)?.getText() || "";
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!; // lines from split are always strings
      let index = line.indexOf(targetName);
      while (index >= 0) {
        // Check it's a word boundary
        const before = index > 0 ? line[index - 1]! : ' ';
        const after = index + targetName.length < line.length ? line[index + targetName.length]! : ' ';
        if (!/[a-zA-Z0-9_]/.test(before) && !/[a-zA-Z0-9_]/.test(after)) {
          locations.push({
            uri: params.textDocument.uri,
            range: {
              start: { line: i, character: index },
              end: { line: i, character: index + targetName.length },
            },
          });
        }
        index = line.indexOf(targetName, index + 1);
      }
    }

    return locations;
  }
);

// ============================================================================
// Document Symbols
// ============================================================================

connection.onDocumentSymbol(
  async (params: DocumentSymbolParams) => {
    const info = documentCache.get(params.textDocument.uri);
    if (!info || !info.ast) return [];

    const symbols: any[] = [];

    for (const decl of info.ast.declarations) {
      if (hasName(decl) && decl.location) {
        symbols.push({
          name: decl.name,
          kind: getSymbolKind(decl.kind),
          range: {
            start: { line: decl.location.start.line - 1, character: decl.location.start.column - 1 },
            end: { line: decl.location.end.line - 1, character: decl.location.end.column - 1 },
          },
          selectionRange: {
            start: { line: decl.location.start.line - 1, character: decl.location.start.column - 1 },
            end: { line: decl.location.start.line - 1, character: decl.location.start.column - 1 + decl.name.length },
          },
        });
      }
    }

    return symbols;
  }
);

function getSymbolKind(kind: string): number {
  switch (kind) {
    case "workflow": return 5; // Module
    case "agent": return 5; // Class
    case "tool": return 2; // Function
    case "type": return 11; // Interface
    case "enum": return 13; // Enum
    case "pattern": return 5; // Class
    default: return 1; // File
  }
}

// ============================================================================
// Code Actions (Quick Fixes)
// ============================================================================

connection.onCodeAction(
  async (params: CodeActionParams) => {
    const actions: any[] = [];
    const diagnostics = params.context.diagnostics;

    for (const diagnostic of diagnostics) {
      if (diagnostic.source === "nexus-verifier") {
        // Quick fix for common verification issues
        if (diagnostic.message.includes("confidence_threshold")) {
          actions.push({
            title: "Lower confidence threshold to 0.8",
            kind: "quickfix",
            diagnostics: [diagnostic],
            edit: {
              changes: {
                [params.textDocument.uri]: [
                  TextEdit.replace(
                    Range.create(
                      diagnostic.range.start.line,
                      diagnostic.range.start.character,
                      diagnostic.range.end.line,
                      diagnostic.range.end.character
                    ),
                    "confidence_threshold: 0.8"
                  ),
                ],
              },
            },
          });
        }

        if (diagnostic.message.includes("Postcondition") && diagnostic.message.includes("cannot be statically guaranteed")) {
          actions.push({
            title: "Add runtime validation step",
            kind: "quickfix",
            diagnostics: [diagnostic],
            edit: {
              changes: {
                [params.textDocument.uri]: [
                  // Would add a Validator step after the agent
                ],
              },
            },
          });
        }

        if (diagnostic.message.includes("unverified endpoint")) {
          actions.push({
            title: "Add to sandbox_egress allowlist",
            kind: "quickfix",
            diagnostics: [diagnostic],
            edit: {
              changes: {
                [params.textDocument.uri]: [
                  // Would add to verify block
                ],
              },
            },
          });
        }
      }
    }

    return actions;
  }
);

// ============================================================================
// Start Server
// ============================================================================

export function startServer(): void {
  documents.listen(connection);
  connection.listen();
  console.error("Nexus LSP Server started");
}

// Auto-start if run directly
// @ts-ignore
if (typeof (globalThis as any).import?.meta?.url === `file://${process.argv[1]}`) {
  startServer();
}