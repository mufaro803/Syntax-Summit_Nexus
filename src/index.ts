/**
 * Nexus DSL - Main Entry Point
 * Public API for programmatic usage
 */

export * from "./ast/types";
export * from "./parser";
export * from "./interpreter";
export * from "./compiler";
export * from "./verifier";
export * from "./lsp";
export * from "./stdlib";

// Version
export const VERSION = "1.0.0";