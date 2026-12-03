/**
 * Nexus DSL - Runtime Values
 * Value representations for the interpreter
 */

import { SourceLocation, GateDeclaration } from "../ast/types";

// ============================================================================
// Base Value Types
// ============================================================================

export type NexusValue =
  | StringValue
  | NumberValue
  | BooleanValue
  | NullValue
  | UndefinedValue
  | ArrayValue
  | ObjectValue
  | DurationValue
  | CurrencyValue
  | FunctionValue
  | AgentValue
  | ToolValue
  | WorkflowValue
  | ErrorValue;

export interface BaseValue {
  type: string;
  location?: SourceLocation;
}

export interface StringValue extends BaseValue {
  type: "string";
  value: string;
}

export interface NumberValue extends BaseValue {
  type: "number";
  value: number;
  isInteger: boolean;
}

export interface BooleanValue extends BaseValue {
  type: "boolean";
  value: boolean;
}

export interface NullValue extends BaseValue {
  type: "null";
  value: null;
}

export interface UndefinedValue extends BaseValue {
  type: "undefined";
  value: undefined;
}

export interface ArrayValue extends BaseValue {
  type: "array";
  elements: NexusValue[];
}

export interface ObjectValue extends BaseValue {
  type: "object";
  properties: Map<string, NexusValue>;
}

export interface DurationValue extends BaseValue {
  type: "duration";
  value: number; // milliseconds
  unit: "ms" | "s" | "m" | "h" | "d";
}

export interface CurrencyValue extends BaseValue {
  type: "currency";
  value: number; // cents
  currency: string; // e.g., "USD"
}

export interface FunctionValue extends BaseValue {
  type: "function";
  name: string;
  parameters: string[];
  body: any; // AST node
  closure: Environment;
  isAsync: boolean;
}

export interface AgentValue extends BaseValue {
  type: "agent";
  name: string;
  config: RuntimeAgentConfig;
}

export interface ToolValue extends BaseValue {
  type: "tool";
  name: string;
  config: RuntimeToolConfig;
}

export interface WorkflowValue extends BaseValue {
  type: "workflow";
  name: string;
  version: string;
  agents: Map<string, AgentValue>;
  gates: Map<string, GateDeclaration>;
  tools: Map<string, ToolValue>;
  pipeline: any;
  verification: any;
  observation: any;
}

export interface ErrorValue extends BaseValue {
  type: "error";
  message: string;
  code: string;
  details?: any;
}

// ============================================================================
// Runtime Config Types (evaluated from AST config expressions)
// ============================================================================

export interface RuntimeAgentConfig {
  model: string;
  temperature: number;
  system: string;
  tools: string[];
  requires: string[];
  ensures: string[];
  memory?: RuntimeMemoryConfig;
  timeout?: number;
  retries?: RuntimeRetryPolicy;
}

export interface RuntimeToolConfig {
  type: "function" | "http" | "builtin";
  schema: any;
  description: string;
  endpoint?: string;
  method?: string;
  auth?: RuntimeAuthConfig;
  implementation?: string;
  execute?: Function;
}

export interface RuntimeMemoryConfig {
  type: "conversation" | "summary" | "vector" | "hybrid";
  maxTokens?: number;
  ttl?: number;
}

export interface RuntimeRetryPolicy {
  maxAttempts: number;
  backoff: number;
  onErrors?: string[];
}

export interface RuntimeAuthConfig {
  type: "bearer" | "apiKey" | "basic" | "oauth";
  token?: string;
  header?: string;
}

// ============================================================================
// Environment
// ============================================================================

export class Environment {
  private variables: Map<string, NexusValue> = new Map();
  private parent?: Environment;

  constructor(parent?: Environment) {
    this.parent = parent;
  }

  define(name: string, value: NexusValue): void {
    this.variables.set(name, value);
  }

  assign(name: string, value: NexusValue): boolean {
    if (this.variables.has(name)) {
      this.variables.set(name, value);
      return true;
    }
    if (this.parent) {
      return this.parent.assign(name, value);
    }
    return false;
  }

  get(name: string): NexusValue | undefined {
    if (this.variables.has(name)) {
      return this.variables.get(name);
    }
    if (this.parent) {
      return this.parent.get(name);
    }
    return undefined;
  }

  getAt(distance: number, name: string): NexusValue | undefined {
    let env: Environment | undefined = this;
    for (let i = 0; i < distance; i++) {
      env = env?.parent;
    }
    return env?.get(name);
  }

  assignAt(distance: number, name: string, value: NexusValue): boolean {
    let env: Environment | undefined = this;
    for (let i = 0; i < distance; i++) {
      env = env?.parent;
    }
    return env?.assign(name, value) ?? false;
  }

  has(name: string): boolean {
    return this.variables.has(name) || (this.parent?.has(name) ?? false);
  }

  createChild(): Environment {
    return new Environment(this);
  }

  getAll(): Map<string, NexusValue> {
    const result = new Map<string, NexusValue>();
    if (this.parent) {
      for (const [k, v] of this.parent.getAll()) {
        result.set(k, v);
      }
    }
    for (const [k, v] of this.variables) {
      result.set(k, v);
    }
    return result;
  }
}

// ============================================================================
// Value Factories
// ============================================================================

export function stringValue(value: string, loc?: SourceLocation): StringValue {
  return { type: "string", value, location: loc };
}

export function numberValue(value: number, loc?: SourceLocation): NumberValue {
  return { type: "number", value, isInteger: Number.isInteger(value), location: loc };
}

export function booleanValue(value: boolean, loc?: SourceLocation): BooleanValue {
  return { type: "boolean", value, location: loc };
}

export function nullValue(loc?: SourceLocation): NullValue {
  return { type: "null", value: null, location: loc };
}

export function undefinedValue(loc?: SourceLocation): UndefinedValue {
  return { type: "undefined", value: undefined, location: loc };
}

export function arrayValue(elements: NexusValue[], loc?: SourceLocation): ArrayValue {
  return { type: "array", elements, location: loc };
}

export function objectValue(properties: Map<string, NexusValue> | Record<string, NexusValue>, loc?: SourceLocation): ObjectValue {
  const map = properties instanceof Map ? properties : new Map(Object.entries(properties));
  return { type: "object", properties: map, location: loc };
}

export function durationValue(ms: number, unit: DurationValue["unit"] = "ms", loc?: SourceLocation): DurationValue {
  return { type: "duration", value: ms, unit, location: loc };
}

export function currencyValue(cents: number, currency = "USD", loc?: SourceLocation): CurrencyValue {
  return { type: "currency", value: cents, currency, location: loc };
}

export function errorValue(message: string, code: string, details?: any, loc?: SourceLocation): ErrorValue {
  return { type: "error", message, code, details, location: loc };
}

// ============================================================================
// Value Operations
// ============================================================================

export function isTruthy(value: NexusValue): boolean {
  switch (value.type) {
    case "boolean": return value.value;
    case "null": return false;
    case "undefined": return false;
    case "number": return value.value !== 0;
    case "string": return value.value.length > 0;
    case "array": return value.elements.length > 0;
    case "object": return value.properties.size > 0;
    default: return true;
  }
}

export function equalValues(a: NexusValue, b: NexusValue): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case "string": return a.value === (b as StringValue).value;
    case "number": return a.value === (b as NumberValue).value;
    case "boolean": return a.value === (b as BooleanValue).value;
    case "null": return true;
    case "undefined": return true;
    case "duration": return a.value === (b as DurationValue).value;
    case "currency": return a.value === (b as CurrencyValue).value && a.currency === (b as CurrencyValue).currency;
    case "array": {
      const aa = a as ArrayValue;
      const bb = b as ArrayValue;
      if (aa.elements.length !== bb.elements.length) return false;
      return aa.elements.every((v, i) => equalValues(v, bb.elements[i]!));
    }
    case "object": {
      const aa = a as ObjectValue;
      const bb = b as ObjectValue;
      if (aa.properties.size !== bb.properties.size) return false;
      for (const [k, v] of aa.properties) {
        if (!bb.properties.has(k) || !equalValues(v, bb.properties.get(k)!)) return false;
      }
      return true;
    }
    default: return a === b; // reference equality for functions, agents, etc.
  }
}

export function valueToString(value: NexusValue): string {
  switch (value.type) {
    case "string": return `"${value.value}"`;
    case "number": return value.value.toString();
    case "boolean": return value.value.toString();
    case "null": return "null";
    case "undefined": return "undefined";
    case "duration": return `${value.value}${value.unit}`;
    case "currency": return `$${(value.value / 100).toFixed(2)}`;
    case "array": return `[${value.elements.map(valueToString).join(", ")}]`;
    case "object": {
      const entries = Array.from(value.properties.entries())
        .map(([k, v]) => `${k}: ${valueToString(v)}`);
      return `{${entries.join(", ")}}`;
    }
    case "function": return `<function ${value.name}>`;
    case "agent": return `<agent ${value.name}>`;
    case "tool": return `<tool ${value.name}>`;
    case "workflow": return `<workflow ${value.name}>`;
    case "error": return `<error: ${value.message}>`;
    default: return `<unknown>`;
  }
}

// ============================================================================
// Type Conversion
// ============================================================================

export function toJavaScript(value: NexusValue): any {
  switch (value.type) {
    case "string": return value.value;
    case "number": return value.value;
    case "boolean": return value.value;
    case "null": return null;
    case "undefined": return undefined;
    case "duration": return value.value;
    case "currency": return value.value / 100;
    case "array": return value.elements.map(toJavaScript);
    case "object": {
      const obj: Record<string, any> = {};
      for (const [k, v] of value.properties) {
        obj[k] = toJavaScript(v);
      }
      return obj;
    }
    default: return valueToString(value);
  }
}

export function fromJavaScript(value: any, loc?: SourceLocation): NexusValue {
  if (value === null) return nullValue(loc);
  if (value === undefined) return undefinedValue(loc);
  if (typeof value === "string") return stringValue(value, loc);
  if (typeof value === "number") return numberValue(value, loc);
  if (typeof value === "boolean") return booleanValue(value, loc);
  if (Array.isArray(value)) return arrayValue(value.map(v => fromJavaScript(v, loc)), loc);
  if (typeof value === "object") {
    const map = new Map<string, NexusValue>();
    for (const [k, v] of Object.entries(value)) {
      map.set(k, fromJavaScript(v, loc));
    }
    return objectValue(map, loc);
  }
  return errorValue(`Cannot convert ${typeof value} to Nexus value`, "CONVERSION_ERROR", { value }, loc);
}