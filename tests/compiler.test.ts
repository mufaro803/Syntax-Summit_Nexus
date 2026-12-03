/**
 * Nexus DSL - Compiler Tests
 */

import { describe, it, expect } from "vitest";
import { parse } from "../src/parser";
import { Compiler, PythonGenerator, TypeScriptGenerator, WasmGenerator } from "../src/compiler";

describe("Compiler", () => {
    const sampleWorkflow = `
        workflow "Test Workflow" version "1.0.0" {
            type User { id: string; name: string; email: string? }
            enum Status { active; inactive; pending }

            agent Processor {
                model: "gpt-4o-mini"
                temperature: 0.1
                system: "Process user data"
                tools: [json_parse]
                requires: [user_id]
                ensures: [user, processed]
                timeout: 30s
            }

            tool json_parse {
                type: "builtin"
                schema: { type: "object", properties: { text: { type: "string" } } }
                description: "Parse JSON"
                implementation: "json_parse"
            }

            pipeline {
                step process = Processor(user_id: input.id)
            }

            verify {
                terminates_within: 60s
                confidence_threshold: 0.8
                cost_budget: $1.00
            }
        }
    `;

    let workflow: any;

    beforeAll(() => {
        const { ast, errors } = parse(sampleWorkflow);
        expect(errors).toHaveLength(0);
        workflow = ast?.declarations[0];
    });

    describe("PythonGenerator", () => {
        it("generates valid Python code", async () => {
            const generator = new PythonGenerator();
            const result = await generator.generate(workflow, {
                target: "python",
                outputDir: "./dist",
            });

            expect(result.files.size).toBeGreaterThan(0);
            const content = result.files.get("test_workflow.py");
            expect(content).toBeDefined();
            expect(content).toContain("class ProcessorAgent(Agent):");
            expect(content).toContain('model = "gpt-4o-mini"');
            expect(content).toContain("async def execute");
            expect(content).toContain("class TestWorkflowWorkflow(Workflow):");
        });

        it("includes type definitions", async () => {
            const generator = new PythonGenerator();
            const result = await generator.generate(workflow, {
                target: "python",
                outputDir: "./dist",
            });

            const content = result.files.get("test_workflow.py");
            expect(content).toContain("@dataclass");
            expect(content).toContain("class User:");
            expect(content).toContain("class Status");
        });

        it("includes verification", async () => {
            const generator = new PythonGenerator();
            const result = await generator.generate(workflow, {
                target: "python",
                outputDir: "./dist",
            });

            const content = result.files.get("test_workflow.py");
            expect(content).toContain("def verify");
        });
    });

    describe("TypeScriptGenerator", () => {
        it("generates valid TypeScript code", async () => {
            const generator = new TypeScriptGenerator();
            const result = await generator.generate(workflow, {
                target: "typescript",
                outputDir: "./dist",
            });

            expect(result.files.size).toBeGreaterThan(0);
            const content = result.files.get("test-workflow.ts");
            expect(content).toBeDefined();
            expect(content).toContain("class ProcessorAgent extends Agent {");
            expect(content).toContain('model = "gpt-4o-mini";');
            expect(content).toContain("async execute");
            expect(content).toContain("class TestWorkflowWorkflow extends Workflow {");
        });

        it("includes interfaces and enums", async () => {
            const generator = new TypeScriptGenerator();
            const result = await generator.generate(workflow, {
                target: "typescript",
                outputDir: "./dist",
            });

            const content = result.files.get("test-workflow.ts");
            expect(content).toContain("interface User {");
            expect(content).toContain("enum Status {");
        });
    });

    describe("WasmGenerator", () => {
        it("generates WIT file", async () => {
            const generator = new WasmGenerator();
            const result = await generator.generate(workflow, {
                target: "wasm",
                outputDir: "./dist",
            });

            expect(result.files.size).toBeGreaterThan(0);
            expect(result.files.has("test-workflow.wit")).toBe(true);

            const wit = result.files.get("test-workflow.wit");
            expect(wit).toContain("package nexus:test-workflow;");
            expect(wit).toContain("interface workflow {");
        });

        it("generates Rust implementation", async () => {
            const generator = new WasmGenerator();
            const result = await generator.generate(workflow, {
                target: "wasm",
                outputDir: "./dist",
            });

            expect(result.files.has("src/lib.rs")).toBe(true);
            expect(result.files.has("Cargo.toml")).toBe(true);
            expect(result.files.has("build.sh")).toBe(true);

            const rust = result.files.get("src/lib.rs");
            expect(rust).toContain("use serde::{Deserialize, Serialize};");
            expect(rust).toContain("struct User {");
            expect(rust).toContain("impl Guest for TestWorkflowWorkflow {");
        });

        it("generates valid Cargo.toml", async () => {
            const generator = new WasmGenerator();
            const result = await generator.generate(workflow, {
                target: "wasm",
                outputDir: "./dist",
            });

            const cargo = result.files.get("Cargo.toml");
            expect(cargo).toContain('name = "test-workflow"');
            expect(cargo).toContain('crate-type = ["cdylib"]');
            expect(cargo).toContain("wit-bindgen");
        });
    });

    describe("Compiler Integration", () => {
        it("compiles gates as fail-closed checks for Python and TypeScript", async () => {
            const code = `
                workflow "Guarded" version "1.0.0" {
                    gate classification {
                        accepts: input.category in [billing, technical]
                        requires_evidence: [input.ticket.subject]
                        rejects_if: input.ticket.blocked
                        on_failure: human_review
                    }
                    pipeline {
                        step checked = classification(input.payload)
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast!.declarations[0] as any;

            const python = await new PythonGenerator().generate(workflow, { target: "python", outputDir: "./dist" });
            const pyCode = python.files.get("guarded.py")!;
            expect(pyCode).toContain('if not ((context.get("input", {}).get("category") in ["billing", "technical"])):');
            expect(pyCode).toContain("required evidence is missing");
            expect(pyCode).toContain("self._gate_classification(context");

            const typescript = await new TypeScriptGenerator().generate(workflow, { target: "typescript", outputDir: "./dist" });
            const tsCode = typescript.files.get("guarded.ts")!;
            expect(tsCode).toContain('["billing", "technical"].includes(context.input?.category)');
            expect(tsCode).toContain("required evidence is missing");
            expect(tsCode).toContain("this._gate_classification(context");
        });

        it("compiles to all targets", async () => {
            const compiler = new Compiler();
            const targets = ["python", "typescript", "wasm"] as const;

            for (const target of targets) {
                const result = await compiler.compile(workflow, {
                    target,
                    outputDir: `./dist/${target}`,
                });
                expect(result.files.size).toBeGreaterThan(0);
                expect(result.mainFile).toBeDefined();
                expect(result.entryPoint).toBeDefined();
            }
        });
    });

    describe("Generated Code Quality", () => {
        it("Python code is syntactically valid", async () => {
            const generator = new PythonGenerator();
            const result = await generator.generate(workflow, {
                target: "python",
                outputDir: "./dist",
            });

            const content = result.files.get("test_workflow.py");
            // Basic syntax checks
            expect(content).not.toContain("undefined");
            expect(content).not.toContain("TODO");
            // Check for balanced braces/parens
            const openBraces = (content?.match(/\{/g) || []).length;
            const closeBraces = (content?.match(/\}/g) || []).length;
            expect(openBraces).toBe(closeBraces);
        });

        it("TypeScript code has proper types", async () => {
            const generator = new TypeScriptGenerator();
            const result = await generator.generate(workflow, {
                target: "typescript",
                outputDir: "./dist",
            });

            const content = result.files.get("test-workflow.ts");
            expect(content).toContain(": string");
            expect(content).toContain(": number");
            expect(content).toContain("Promise<");
        });
    });
});