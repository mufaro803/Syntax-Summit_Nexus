/**
 * Nexus DSL - Interpreter
 * Executes Nexus workflows with excellent error messages and debugging
 */

import {
  Program,
  WorkflowDeclaration,
  AgentDeclaration,
  GateDeclaration,
  ToolDeclaration,
  TypeDeclaration,
  EnumDeclaration,
  PatternDeclaration,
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
  SourceLocation,
} from "../ast/types";
import {
  NexusValue,
  Environment,
  stringValue,
  numberValue,
  booleanValue,
  nullValue,
  undefinedValue,
  arrayValue,
  objectValue,
  durationValue,
  currencyValue,
  errorValue,
  AgentValue,
  ToolValue,
  WorkflowValue,
  FunctionValue,
  isTruthy,
  equalValues,
  valueToString,
  toJavaScript,
  fromJavaScript,
  RuntimeToolConfig,
  DurationValue,
  CurrencyValue,
} from "./values";
import { EventEmitter } from "events";
import { parse } from "../parser";

// ============================================================================
// Runtime Errors
// ============================================================================

export class NexusRuntimeError extends Error {
  public readonly code: string;
  public readonly location?: SourceLocation;
  public readonly suggestions: string[];

  constructor(message: string, code: string, location?: SourceLocation, suggestions: string[] = []) {
    super(message);
    this.name = "NexusRuntimeError";
    this.code = code;
    this.location = location;
    this.suggestions = suggestions;
  }
}

export class NexusVerificationError extends Error {
  public readonly violations: InterpreterVerificationViolation[];

  constructor(violations: InterpreterVerificationViolation[]) {
    super(`Verification failed: ${violations.length} violation(s)`);
    this.name = "NexusVerificationError";
    this.violations = violations;
  }
}

export interface InterpreterVerificationViolation {
  property: string;
  message: string;
  severity: "error" | "warning" | "info";
  location?: SourceLocation;
  suggestion?: string;
}

// ============================================================================
// Interpreter Context
// ============================================================================

export interface InterpreterContext {
  globals: Environment;
  workflows: Map<string, WorkflowValue>;
  agents: Map<string, AgentValue>;
  tools: Map<string, ToolValue>;
  types: Map<string, any>;
  enums: Map<string, any>;
  patterns: Map<string, any>;
  eventEmitter: EventEmitter;
  config: InterpreterConfig;
}

export interface InterpreterConfig {
  maxSteps: number;
  stepTimeout: number;
  enableVerification: boolean;
  enableObservability: boolean;
  mockLLM: boolean;
  llmResponses?: Map<string, any>;
}

// ============================================================================
// Main Interpreter Class
// ============================================================================

export class Interpreter extends EventEmitter {
  private context: InterpreterContext;
  private currentWorkflow?: WorkflowValue;
  private stepCount = 0;
  private startTime = 0;

  constructor(config: Partial<InterpreterConfig> = {}) {
    super();
    this.context = {
      globals: new Environment(),
      workflows: new Map(),
      agents: new Map(),
      tools: new Map(),
      types: new Map(),
      enums: new Map(),
      patterns: new Map(),
      eventEmitter: this,
      config: {
        maxSteps: config.maxSteps ?? 1000,
        stepTimeout: config.stepTimeout ?? 30000,
        enableVerification: config.enableVerification ?? true,
        enableObservability: config.enableObservability ?? true,
        mockLLM: config.mockLLM ?? true,
        llmResponses: config.llmResponses ?? new Map(),
      },
    };

    // Initialize built-ins
    this.initializeBuiltins();
  }

  private initializeBuiltins(): void {
    // Built-in tools
    this.defineBuiltinTool("http_request", {
      type: "http",
      schema: { type: "object", properties: { url: { type: "string" }, method: { type: "string" } } },
      description: "Make HTTP request",
      async execute(args: any) {
        // Mock implementation
        return { status: 200, data: { mock: true } };
      },
    });

    this.defineBuiltinTool("json_parse", {
      type: "function",
      schema: { type: "object", properties: { text: { type: "string" } } },
      description: "Parse JSON string",
      execute(args: any) {
        return JSON.parse(args.text);
      },
    });

    this.defineBuiltinTool("regex_extract", {
      type: "function",
      schema: { type: "object", properties: { text: { type: "string" }, pattern: { type: "string" } } },
      description: "Extract regex matches",
      execute(args: any) {
        const regex = new RegExp(args.pattern);
        const match = args.text.match(regex);
        return match ? match[0] : null;
      },
    });

    this.defineBuiltinTool("datetime_now", {
      type: "function",
      schema: { type: "object", properties: {} },
      description: "Get current datetime",
      execute() {
        return new Date().toISOString();
      },
    });

    this.defineBuiltinTool("uuid_generate", {
      type: "function",
      schema: { type: "object", properties: {} },
      description: "Generate UUID",
      execute() {
        return crypto.randomUUID();
      },
    });
  }

  // Helper to convert NexusValue to number
  private toNumber(val: NexusValue): number {
    switch (val.type) {
      case "number": return val.value;
      case "string": return parseFloat(val.value) || 0;
      case "boolean": return val.value ? 1 : 0;
      case "duration": return val.value;
      case "currency": return val.value / 100;
      default: return 0;
    }
  }

  // ============================================================================
  // Public API
  // ============================================================================

  async interpret(program: Program, input: Record<string, any> = {}): Promise<NexusValue> {
    this.startTime = Date.now();
    this.stepCount = 0;

    // First pass: register all declarations
    for (const decl of program.declarations) {
      await this.visitDeclaration(decl);
    }

    // Find main workflow (first one or exported)
    const workflowName = program.exports[0]?.names[0] || program.declarations
      .filter(d => d.kind === "workflow")
      .map(d => (d as WorkflowDeclaration).name)[0];

    if (!workflowName) {
      throw new NexusRuntimeError("No workflow found to execute", "NO_WORKFLOW");
    }

    const workflow = this.context.workflows.get(workflowName);
    if (!workflow) {
      throw new NexusRuntimeError(`Workflow '${workflowName}' not found`, "WORKFLOW_NOT_FOUND");
    }

    return this.executeWorkflow(workflow, input);
  }

  async executeWorkflow(workflow: WorkflowValue, input: Record<string, any>): Promise<NexusValue> {
    this.currentWorkflow = workflow;
    this.emit("workflow:start", { workflow: workflow.name, input });

    // Create workflow environment
    const workflowEnv = this.context.globals.createChild();

    // Bind input variables
    workflowEnv.define("input", fromJavaScript(input));
    for (const [key, value] of Object.entries(input)) {
      workflowEnv.define(key, fromJavaScript(value));
    }

    // Run verification if enabled
    if (this.context.config.enableVerification) {
      const violations = await this.verifyWorkflow(workflow, workflowEnv);
      if (violations.some(v => v.severity === "error")) {
        throw new NexusVerificationError(violations);
      }
      // Emit warnings
      for (const v of violations.filter(v => v.severity === "warning")) {
        this.emit("verification:warning", v);
      }
    }

    // Execute pipeline
    const result = await this.executePipeline(workflow.pipeline, workflowEnv);

    this.emit("workflow:complete", { workflow: workflow.name, result, duration: Date.now() - this.startTime });
    return result;
  }

  async executeStep(agentName: string, args: Record<string, any>): Promise<NexusValue> {
    const agent = this.context.agents.get(agentName);
    if (!agent) {
      throw new NexusRuntimeError(`Agent '${agentName}' not found`, "AGENT_NOT_FOUND");
    }

    this.stepCount++;
    if (this.stepCount > this.context.config.maxSteps) {
      throw new NexusRuntimeError("Max steps exceeded", "MAX_STEPS_EXCEEDED");
    }

    this.emit("step:start", { agent: agentName, args, step: this.stepCount });

    const startTime = Date.now();
    let result: NexusValue;

    try {
      if (this.context.config.mockLLM) {
        result = await this.mockAgentExecution(agent, args);
      } else {
        result = await this.realAgentExecution(agent, args);
      }
    } catch (error) {
      this.emit("step:error", { agent: agentName, error, step: this.stepCount });
      throw error;
    }

    const duration = Date.now() - startTime;
    this.emit("step:complete", { agent: agentName, result, duration, step: this.stepCount });

    return result;
  }

  // ============================================================================
  // Visitor Methods
  // ============================================================================

  private async visitDeclaration(decl: any): Promise<void> {
    switch (decl.kind) {
      case "workflow":
        await this.visitWorkflow(decl);
        break;
      case "agent":
        await this.visitAgent(decl);
        break;
      case "tool":
        await this.visitTool(decl);
        break;
      case "type":
        this.visitType(decl);
        break;
      case "enum":
        this.visitEnum(decl);
        break;
      case "pattern":
        this.visitPattern(decl);
        break;
    }
  }

  private async visitWorkflow(decl: WorkflowDeclaration): Promise<void> {
    // Register agents and tools first
    for (const agent of decl.agents) {
      await this.visitAgent(agent);
    }
    for (const tool of decl.tools) {
      await this.visitTool(tool);
    }

    const workflow: WorkflowValue = {
      type: "workflow",
      name: decl.name,
      version: decl.version,
      agents: new Map(decl.agents.map(a => [a.name, this.context.agents.get(a.name)!])),
      gates: new Map(decl.gates.map(gate => [gate.name, gate])),
      tools: new Map(decl.tools.map(t => [t.name, this.context.tools.get(t.name)!])),
      pipeline: decl.pipeline,
      verification: decl.verification,
      observation: decl.observation,
      location: decl.location,
    };

    this.context.workflows.set(decl.name, workflow);
  }

  private async visitAgent(decl: AgentDeclaration): Promise<void> {
    // Evaluate config expressions in a temporary environment
    const tempEnv = this.context.globals.createChild();
    const config = await this.evaluateAgentConfig(decl.config, tempEnv);

    const agent: AgentValue = {
      type: "agent",
      name: decl.name,
      config,
      location: decl.location,
    };

    this.context.agents.set(decl.name, agent);
  }

  private async visitTool(decl: ToolDeclaration): Promise<void> {
    const tempEnv = this.context.globals.createChild();
    const config = await this.evaluateToolConfig(decl.config, tempEnv);

    const tool: ToolValue = {
      type: "tool",
      name: decl.name,
      config,
      location: decl.location,
    };

    this.context.tools.set(decl.name, tool);
  }

  private visitType(decl: TypeDeclaration): void {
    this.context.types.set(decl.name, decl);
  }

  private visitEnum(decl: EnumDeclaration): void {
    this.context.enums.set(decl.name, decl);
  }

  private visitPattern(decl: PatternDeclaration): void {
    this.context.patterns.set(decl.name, decl);
  }

  // ============================================================================
  // Config Evaluation
  // ============================================================================

  private async evaluateAgentConfig(config: any, env: Environment): Promise<any> {
    return {
      model: await this.evaluateExpression(config.model, env),
      temperature: config.temperature ? await this.evaluateExpression(config.temperature, env) : 0.7,
      system: await this.evaluateExpression(config.system, env),
      tools: config.tools || [],
      requires: config.requires || [],
      ensures: config.ensures || [],
      memory: config.memory,
      timeout: config.timeout ? await this.evaluateExpression(config.timeout, env) : 30000,
      retries: config.retries,
    };
  }

  private async evaluateToolConfig(config: any, env: Environment): Promise<any> {
    return {
      type: await this.evaluateExpression(config.type, env),
      schema: await this.evaluateExpression(config.schema, env),
      description: await this.evaluateExpression(config.description, env),
      endpoint: config.endpoint ? await this.evaluateExpression(config.endpoint, env) : undefined,
      method: config.method ? await this.evaluateExpression(config.method, env) : "POST",
      auth: config.auth,
      implementation: config.implementation ? await this.evaluateExpression(config.implementation, env) : undefined,
    };
  }

  // ============================================================================
  // Expression Evaluation
  // ============================================================================

  async evaluateExpression(expr: Expression, env: Environment): Promise<NexusValue> {
    const loc = expr.location;
    switch (expr.kind) {
      case "literal":
        return this.evaluateLiteral(expr);
      case "variable":
        return this.evaluateVariable(expr, env);
      case "binary":
        return this.evaluateBinary(expr, env);
      case "unary":
        return this.evaluateUnary(expr, env);
      case "call":
        return this.evaluateCall(expr, env);
      case "member":
        return this.evaluateMember(expr, env);
      case "index":
        return this.evaluateIndex(expr, env);
      case "lambda":
        return this.evaluateLambda(expr, env);
      case "match":
        return this.evaluateMatch(expr, env);
      case "ternary":
        return this.evaluateTernary(expr, env);
      case "pipeline":
        return this.evaluatePipelineExpression(expr, env);
      default:
        return errorValue(`Unknown expression kind: ${(expr as any).kind}`, "UNKNOWN_EXPRESSION", {}, loc);
    }
  }

  private evaluateLiteral(expr: LiteralExpression): NexusValue {
    switch (expr.type) {
      case "string": return stringValue(expr.value as string, expr.location);
      case "int":
      case "float": return numberValue(expr.value as number, expr.location);
      case "bool": return booleanValue(expr.value as boolean, expr.location);
      case "duration": return this.parseDuration(expr.value as string, expr.location);
      case "currency": return this.parseCurrency(expr.value as string, expr.location);
      case "json": return fromJavaScript(expr.value, expr.location);
      default: return stringValue(String(expr.value), expr.location);
    }
  }

  private parseDuration(value: string, loc?: SourceLocation): DurationValue {
    const match = value.match(/^(-?\d+(?:\.\d+)?)(ms|s|m|h|d)$/);
    if (!match) return durationValue(0, "ms", loc);
    const num = parseFloat(match[1]!);
    const unit = match[2]! as DurationValue["unit"];
    const multipliers = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
    return durationValue(num * multipliers[unit], unit, loc);
  }

  private parseCurrency(value: string, loc?: SourceLocation): CurrencyValue {
    const match = value.match(/^\$(\d+(?:\.\d+)?)$/);
    if (!match) return currencyValue(0, "USD", loc);
    const dollars = parseFloat(match[1]!);
    return currencyValue(Math.round(dollars * 100), "USD", loc);
  }

  private evaluateVariable(expr: VariableExpression, env: Environment): NexusValue {
    let current: NexusValue | undefined;

    // Handle path like input.ticket_id
    if (expr.path.length === 1) {
      current = env.get(expr.name);
    } else {
      const root = env.get(expr.path[0]!);
      if (!root) return undefinedValue(expr.location);
      current = root;
      for (let i = 1; i < expr.path.length; i++) {
        if (current.type === "object") {
          current = (current as any).properties.get(expr.path[i]!);
        } else if (current.type === "array") {
          const idx = parseInt(expr.path[i]!);
          current = (current as any).elements[idx];
        } else {
          return undefinedValue(expr.location);
        }
        if (!current) return undefinedValue(expr.location);
      }
    }

    return current ?? undefinedValue(expr.location);
  }

  private async evaluateBinary(expr: BinaryExpression, env: Environment): Promise<NexusValue> {
    const left = await this.evaluateExpression(expr.left, env);
    if (expr.operator === "in") {
      if (expr.right.kind === "literal" && expr.right.type === "json" && Array.isArray(expr.right.value)) {
        const values = await Promise.all(expr.right.value.map(async (item: any) => {
          if (item?.kind === "variable" && !env.has(item.name)) return stringValue(item.name);
          return this.evaluateExpression(item, env);
        }));
        return booleanValue(values.some(value => equalValues(left, value)), expr.location);
      }
      const right = await this.evaluateExpression(expr.right, env);
      if (right.type === "array") {
        return booleanValue(right.elements.some(value => equalValues(left, value)), expr.location);
      }
      if (right.type === "string" && left.type === "string") {
        return booleanValue(right.value.includes(left.value), expr.location);
      }
      return errorValue(`Right operand of 'in' must be an array or string, received ${right.type}`, "TYPE_MISMATCH", {}, expr.location);
    }
    const right = await this.evaluateExpression(expr.right, env);

    // Handle nullish coalescing
    if (expr.operator === "??") {
      if (left.type === "null" || left.type === "undefined") {
        return right;
      }
      return left;
    }

    // Handle logical operators with short-circuit
    if (expr.operator === "and") {
      return isTruthy(left) ? right : left;
    }
    if (expr.operator === "or") {
      return isTruthy(left) ? left : right;
    }

    // Arithmetic and comparison
    if (left.type === "number" && right.type === "number") {
      const l = left.value;
      const r = right.value;
      let result: number | boolean;
      switch (expr.operator) {
        case "+": result = l + r; break;
        case "-": result = l - r; break;
        case "*": result = l * r; break;
        case "/": result = l / r; break;
        case "%": result = l % r; break;
        case "==": result = l === r; break;
        case "!=": result = l !== r; break;
        case "<": result = l < r; break;
        case ">": result = l > r; break;
        case "<=": result = l <= r; break;
        case ">=": result = l >= r; break;
        default: return errorValue(`Unknown operator ${expr.operator} for numbers`, "UNKNOWN_OPERATOR", {}, expr.location);
      }
      return typeof result === "boolean" ? booleanValue(result, expr.location) : numberValue(result, expr.location);
    }

    // String concatenation
    if (expr.operator === "+" && left.type === "string" && right.type === "string") {
      return stringValue(left.value + right.value, expr.location);
    }

    // Equality for all types
    if (expr.operator === "==" || expr.operator === "!=") {
      const eq = equalValues(left, right);
      return booleanValue(expr.operator === "==" ? eq : !eq, expr.location);
    }

    return errorValue(`Type mismatch for operator ${expr.operator}: ${left.type} ${expr.operator} ${right.type}`, "TYPE_MISMATCH", { left: left.type, right: right.type }, expr.location);
  }

  private async evaluateUnary(expr: UnaryExpression, env: Environment): Promise<NexusValue> {
    const operand = await this.evaluateExpression(expr.operand, env);

    switch (expr.operator) {
      case "-":
        if (operand.type === "number") return numberValue(-operand.value, expr.location);
        return errorValue("Unary minus requires number", "TYPE_ERROR", {}, expr.location);
      case "not":
        return booleanValue(!isTruthy(operand), expr.location);
      case "?":
        // Optional chaining - handled in member/index
        return operand;
      default:
        return errorValue(`Unknown unary operator ${expr.operator}`, "UNKNOWN_OPERATOR", {}, expr.location);
    }
  }

  private async evaluateCall(expr: CallExpression, env: Environment): Promise<NexusValue> {
    const callee = await this.evaluateExpression(expr.callee, env);
    const args = await Promise.all(expr.arguments.map(arg => this.evaluateExpression(arg, env)));

    // Built-in function calls
    if (callee.type === "function") {
      return this.callFunction(callee, args, env);
    }

    if (callee.type === "tool") {
      return this.callTool(callee, args);
    }

    if (callee.type === "agent") {
      return this.executeAgent(callee, args);
    }

    return errorValue(`${valueToString(callee)} is not callable`, "NOT_CALLABLE", { callee: callee.type }, expr.location);
  }

  private async evaluateMember(expr: MemberExpression, env: Environment): Promise<NexusValue> {
    const object = await this.evaluateExpression(expr.object, env);

    if (object.type === "object") {
      const value = (object as any).properties.get(expr.property);
      if (value !== undefined) return value;
      if (expr.optional) return undefinedValue(expr.location);
      return errorValue(`Property '${expr.property}' not found`, "PROPERTY_NOT_FOUND", { property: expr.property }, expr.location);
    }

    if (object.type === "array" && expr.property === "length") {
      return numberValue((object as any).elements.length, expr.location);
    }

    return errorValue(`Cannot access property on ${object.type}`, "INVALID_MEMBER_ACCESS", { type: object.type }, expr.location);
  }

  private async evaluateIndex(expr: IndexExpression, env: Environment): Promise<NexusValue> {
    const object = await this.evaluateExpression(expr.object, env);
    const index = await this.evaluateExpression(expr.index, env);

    if (object.type === "array" && index.type === "number") {
      const idx = index.value;
      if (idx >= 0 && idx < (object as any).elements.length) {
        return (object as any).elements[idx];
      }
      return undefinedValue(expr.location);
    }

    if (object.type === "object" && index.type === "string") {
      const value = (object as any).properties.get(index.value);
      return value ?? undefinedValue(expr.location);
    }

    return errorValue(`Invalid index operation`, "INVALID_INDEX", { object: object.type, index: index.type }, expr.location);
  }

  private evaluateLambda(expr: LambdaExpression, env: Environment): FunctionValue {
    return {
      type: "function",
      name: "<lambda>",
      parameters: expr.parameters.map(p => p.name),
      body: expr.body,
      closure: env,
      isAsync: true,
      location: expr.location,
    };
  }

  private async evaluateMatch(expr: MatchExpression, env: Environment): Promise<NexusValue> {
    const subject = await this.evaluateExpression(expr.subject, env);

    for (const case_ of expr.cases) {
      if (this.matchPattern(case_.pattern, subject)) {
        if (case_.guard) {
          const guardResult = await this.evaluateExpression(case_.guard, env);
          if (!isTruthy(guardResult)) continue;
        }
        return this.evaluateExpression(case_.body, env);
      }
    }

    return undefinedValue(expr.location);
  }

  private matchPattern(pattern: any, value: NexusValue): boolean {
    switch (pattern.kind) {
      case "literal":
        return equalValues(value, this.evaluateLiteral(pattern));
      case "identifier":
        return true; // binds variable
      case "wildcard":
        return true;
      case "enum":
        return value.type === "string" && value.value === pattern.variant;
      default:
        return false;
    }
  }

  private async evaluateTernary(expr: TernaryExpression, env: Environment): Promise<NexusValue> {
    const condition = await this.evaluateExpression(expr.condition, env);
    if (isTruthy(condition)) {
      return this.evaluateExpression(expr.thenBranch, env);
    }
    return this.evaluateExpression(expr.elseBranch, env);
  }

  private async evaluatePipelineExpression(expr: any, env: Environment): Promise<NexusValue> {
    // Pipeline expressions are not directly executable, return as value
    return fromJavaScript(expr, expr.location);
  }

  // ============================================================================
  // Function/Tool/Agent Calling
  // ============================================================================

  private async callFunction(fn: FunctionValue, args: NexusValue[], env: Environment): Promise<NexusValue> {
    const callEnv = fn.closure.createChild();
    for (let i = 0; i < fn.parameters.length; i++) {
      callEnv.define(fn.parameters[i]!, args[i] ?? undefinedValue());
    }
    // Would need to evaluate body in callEnv
    return undefinedValue(); // Simplified
  }

  private async callTool(tool: ToolValue, args: NexusValue[]): Promise<NexusValue> {
    const jsArgs = args.map(toJavaScript);
    const combined = Object.assign({}, ...jsArgs);

    if (tool.config.type === "builtin" && tool.config.execute) {
      try {
        const result = await tool.config.execute(combined);
        return fromJavaScript(result);
      } catch (error) {
        return errorValue(`Tool execution failed: ${error}`, "TOOL_ERROR", { tool: tool.name }, tool.location);
      }
    }

    // Mock for other tool types
    return objectValue({
      mock: booleanValue(true),
      tool: stringValue(tool.name),
      args: objectValue(combined as Record<string, NexusValue>),
    });
  }

  private async executeAgent(agent: AgentValue, args: NexusValue[]): Promise<NexusValue> {
    const jsArgs = Object.assign({}, ...args.map(toJavaScript));
    return this.executeStep(agent.name, jsArgs);
  }

  // ============================================================================
  // Pipeline Execution
  // ============================================================================

  private async executePipeline(pipeline: PipelineBlock, env: Environment): Promise<NexusValue> {
    const loc = pipeline.location;
    switch (pipeline.kind) {
      case "sequential":
        return this.executeSequential(pipeline, env);
      case "parallel":
        return this.executeParallel(pipeline, env);
      case "branch":
        return this.executeBranch(pipeline, env);
      case "loop":
        return this.executeLoop(pipeline, env);
      case "human":
        return this.executeHuman(pipeline, env);
      default:
        return errorValue(`Unknown pipeline kind: ${(pipeline as any).kind}`, "UNKNOWN_PIPELINE", {}, loc);
    }
  }

  private async executeSequential(pipeline: SequentialPipeline, env: Environment): Promise<NexusValue> {
    let lastResult: NexusValue = undefinedValue();

    for (const step of pipeline.steps) {
      // Only execute PipelineStep (skip nested pipeline blocks)
      if (step.kind !== "step") {
        // For nested pipeline blocks, execute them as sub-pipelines
        if (step.kind === "parallel") {
          lastResult = await this.executeParallel(step, env);
        } else if (step.kind === "branch") {
          lastResult = await this.executeBranch(step, env);
        } else if (step.kind === "loop") {
          lastResult = await this.executeLoop(step, env);
        } else if (step.kind === "human") {
          lastResult = await this.executeHuman(step, env);
        }
        continue;
      }

      const s = step as PipelineStep;
      // Check dependencies
      if (s.dependsOn) {
        for (const dep of s.dependsOn) {
          if (!env.has(dep)) {
            return errorValue(`Dependency '${dep}' not satisfied`, "DEPENDENCY_NOT_MET", { step: s.name }, s.location);
          }
        }
      }

      // Evaluate arguments
      const result = await this.executePipelineStep(s, env);

      // Bind result
      env.define(s.name, result);
      lastResult = result;

      // Run observation hooks
      await this.runObservationHooks("on_step_complete", { step: s.name, result, env });
    }

    return lastResult;
  }

  private async executeParallel(pipeline: ParallelPipeline, env: Environment): Promise<NexusValue> {
    const promises = pipeline.steps.map(async (step) => {
      // Only process PipelineStep
      if (step.kind !== "step") {
        // For nested pipeline blocks, execute them
        const kind = step.kind;
        if (kind === "parallel") {
          return { name: kind, result: await this.executeParallel(step, env) };
        } else if (kind === "branch") {
          return { name: kind, result: await this.executeBranch(step, env) };
        } else if (kind === "loop") {
          return { name: kind, result: await this.executeLoop(step, env) };
        } else if (kind === "human") {
          return { name: kind, result: await this.executeHuman(step, env) };
        }
        return { name: kind, result: undefinedValue() };
      }
      const s = step as PipelineStep;
      const result = await this.executePipelineStep(s, env);
      return { name: s.name, result };
    });

    const results = await Promise.all(promises);
    for (const { name, result } of results) {
      env.define(name, result);
    }

    return arrayValue(results.map(r => r.result));
  }

  private async executePipelineStep(step: PipelineStep, env: Environment): Promise<NexusValue> {
    const args: Record<string, NexusValue> = {};
    for (const [key, expression] of Object.entries(step.arguments)) {
      args[key] = await this.evaluateExpression(expression, env);
    }
    const gate = this.currentWorkflow?.gates.get(step.agent);
    if (gate) return this.executeGate(gate, args, env);
    return this.executeStep(step.agent, Object.fromEntries(
      Object.entries(args).map(([key, value]) => [key, toJavaScript(value)])
    ));
  }

  private async executeGate(
    gate: GateDeclaration,
    args: Record<string, NexusValue>,
    env: Environment,
  ): Promise<NexusValue> {
    this.stepCount++;
    if (this.stepCount > this.context.config.maxSteps) {
      throw new NexusRuntimeError("Max steps exceeded", "MAX_STEPS_EXCEEDED");
    }
    this.emit("gate:start", { gate: gate.name, step: this.stepCount });

    const missingEvidence: string[] = [];
    for (const evidenceExpression of gate.requiresEvidence) {
      const evidence = await this.evaluateExpression(evidenceExpression, env);
      if (evidence.type === "undefined" || evidence.type === "null" || evidence.type === "error") {
        missingEvidence.push(this.expressionPath(evidenceExpression));
      }
    }

    const accepted = await this.evaluateExpression(gate.accepts, env);
    const acceptanceCouldNotBeEvaluated =
      accepted.type === "error" || accepted.type === "undefined" || accepted.type === "null";
    const rejection = gate.rejectsIf ? await this.evaluateExpression(gate.rejectsIf, env) : undefined;
    const rejectionCouldNotBeEvaluated = rejection
      ? rejection.type === "error" || rejection.type === "undefined" || rejection.type === "null"
      : false;
    const rejectedByPredicate = rejection ? isTruthy(rejection) : false;

    let reason: string | undefined;
    if (missingEvidence.length > 0) {
      reason = `required evidence is missing: ${missingEvidence.join(", ")}`;
    } else if (acceptanceCouldNotBeEvaluated) {
      reason = "acceptance condition could not be evaluated";
    } else if (!isTruthy(accepted)) {
      reason = "acceptance condition was false";
    } else if (rejectionCouldNotBeEvaluated) {
      reason = "rejection condition could not be evaluated";
    } else if (rejectedByPredicate) {
      reason = "rejection condition was true";
    }

    if (reason) {
      const details = {
        gate: gate.name,
        reason,
        onFailure: gate.onFailure,
        missingEvidence,
        value: toJavaScript(args["$0"] ?? args["input"] ?? args["value"] ?? objectValue(args)),
      };
      this.emit("gate:failure", details);
      throw new NexusRuntimeError(
        `Gate '${gate.name}' rejected the input: ${reason}${gate.onFailure === "human_review" ? "; human review is required" : ""}`,
        "GATE_REJECTED",
        gate.location,
        gate.onFailure === "human_review" ? ["Route the item to a human reviewer before continuing"] : [],
      );
    }

    this.emit("gate:pass", { gate: gate.name, evidenceCount: gate.requiresEvidence.length });
    const positionalInput = args["$0"];
    const namedInput = args["input"] ?? args["value"];
    return positionalInput ?? namedInput ?? objectValue(args);
  }

  private expressionPath(expression: Expression): string {
    if (expression.kind === "variable") return expression.path.join(".");
    if (expression.kind === "member") return `${this.expressionPath(expression.object)}.${expression.property}`;
    return "evidence";
  }

  private async executeBranch(pipeline: BranchPipeline, env: Environment): Promise<NexusValue> {
    const condition = await this.evaluateExpression(pipeline.condition, env);

    for (const branch of pipeline.branches) {
      let shouldExecute = false;
      if (branch.condition) {
        const condResult = await this.evaluateExpression(branch.condition, env);
        shouldExecute = isTruthy(condResult);
      } else {
        shouldExecute = !isTruthy(condition); // else branch
      }

      if (shouldExecute) {
        return this.executePipeline(branch.pipeline, env);
      }
    }

    return undefinedValue();
  }

  private async executeLoop(pipeline: LoopPipeline, env: Environment): Promise<NexusValue> {
    const maxIterVal = await this.evaluateExpression(pipeline.maxIterations, env);
    const maxIterations = this.toNumber(maxIterVal);
    let iteration = 0;
    let lastResult: NexusValue = undefinedValue();

    while (iteration < maxIterations) {
      const condition = await this.evaluateExpression(pipeline.condition, env);
      if (!isTruthy(condition)) break;

      const result = await this.executePipeline(pipeline.body, env);
      lastResult = result;
      iteration++;
    }

    return lastResult;
  }

  private async executeHuman(pipeline: HumanPipeline, env: Environment): Promise<NexusValue> {
    // In mock mode, auto-select first option
    if (this.context.config.mockLLM) {
      // Evaluate each option expression
      const evaluatedOptions: NexusValue[] = [];
      for (const optExpr of pipeline.options) {
        evaluatedOptions.push(await this.evaluateExpression(optExpr, env));
      }
      if (evaluatedOptions.length > 0) {
        return evaluatedOptions[0]!;
      }
      return stringValue("auto-approved");
    }

    // Real implementation would prompt user
    this.emit("human:input", { prompt: pipeline.prompt, options: pipeline.options });
    return stringValue("waiting-for-human");
  }

  // ============================================================================
  // Verification
  // ============================================================================

  private async verifyWorkflow(workflow: WorkflowValue, env: Environment): Promise<InterpreterVerificationViolation[]> {
    const violations: InterpreterVerificationViolation[] = [];

    for (const prop of workflow.verification.properties) {
      const value = await this.evaluateExpression(prop.value, env);

      switch (prop.name) {
        case "terminates_within":
          // Would check estimated execution time
          break;
        case "confidence_threshold":
          if (value.type === "number" && (value.value < 0 || value.value > 1)) {
            violations.push({
              property: prop.name,
              message: `Confidence threshold must be between 0 and 1, got ${value.value}`,
              severity: "error",
              location: prop.location,
              suggestion: "Use a value like 0.85",
            });
          }
          break;
        case "cost_budget":
          // Would estimate cost
          break;
        case "pii_safe":
          // Would check for PII handling
          break;
        case "invariant":
          if (value.type === "boolean" && value.value === false) {
            violations.push({
              property: prop.name,
              message: `Invariant violated: ${prop.value}`,
              severity: "error",
              location: prop.location,
            });
          }
          break;
      }
    }

    // Control flow verification
    const flowViolations = this.verifyControlFlow(workflow);
    violations.push(...flowViolations);

    return violations;
  }

  private verifyControlFlow(workflow: WorkflowValue): InterpreterVerificationViolation[] {
    const violations: InterpreterVerificationViolation[] = [];

    // Check for unreachable steps
    // Check for deadlocks in parallel
    // Check for infinite loops
    // Simplified for now

    return violations;
  }

  // ============================================================================
  // Observability
  // ============================================================================

  private async runObservationHooks(event: string, data: any): Promise<void> {
    if (!this.currentWorkflow || !this.context.config.enableObservability) return;

    for (const hook of this.currentWorkflow.observation.hooks) {
      if (hook.event === event) {
        try {
          await this.evaluateExpression(hook.action, this.context.globals);
        } catch (error) {
          this.emit("observation:error", { event, error });
        }
      }
    }
  }

  // ============================================================================
  // Mock Execution
  // ============================================================================

  private async mockAgentExecution(agent: AgentValue, args: Record<string, any>): Promise<NexusValue> {
    // Return mock response based on agent name
    const mockResponses: Record<string, any> = {
      Classifier: { category: "technical", urgency: "high", confidence: 0.92 },
      Router: { assignee: "tech-team", sla_deadline: "4h" },
      Resolver: { resolution: "Fixed by restarting service", customer_notified: true },
      Extractor: { entities: ["error", "timeout", "service"] },
      Summarizer: { summary: "Customer reports timeout errors" },
      Validator: { valid: true, issues: [] },
    };

    const response = mockResponses[agent.name] || { result: "mock completed", agent: agent.name };
    return fromJavaScript({ ...response, _mock: true, _agent: agent.name });
  }

  private async realAgentExecution(agent: AgentValue, args: Record<string, any>): Promise<NexusValue> {
    // Real LLM integration would go here
    throw new NexusRuntimeError("Real LLM execution not implemented", "NOT_IMPLEMENTED");
  }

  // ============================================================================
  // Built-in Tools
  // ============================================================================

  defineBuiltinTool(name: string, config: RuntimeToolConfig & { execute: Function }): void {
    const tool: ToolValue = {
      type: "tool",
      name,
      config: { ...config, type: "builtin" },
      location: dummyLocation(),
    };
    this.context.tools.set(name, tool);
  }

  // ============================================================================
  // REPL Support
  // ============================================================================

  async replEvaluate(code: string): Promise<NexusValue> {
    const { ast, errors } = parse(code, "<repl>");
    if (errors.length > 0) {
      return errorValue(errors.map((e: any) => e.message).join("\n"), "PARSE_ERROR", { errors });
    }
    if (!ast) return undefinedValue();

    // Execute in REPL context
    return this.interpret(ast);
  }

  getContext(): InterpreterContext {
    return this.context;
  }
}

// ============================================================================
// Dummy Location Helper
// ============================================================================

function dummyLocation(): SourceLocation {
  return {
    start: { line: 0, column: 0, offset: 0 },
    end: { line: 0, column: 0, offset: 0 },
    file: "<repl>",
  };
}

