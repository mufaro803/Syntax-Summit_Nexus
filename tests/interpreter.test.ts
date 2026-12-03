/**
 * Nexus DSL - Interpreter Tests
 */

import { describe, it, expect, beforeEach } from "vitest";
import { parse } from "../src/parser";
import { Interpreter } from "../src/interpreter";
import { toJavaScript } from "../src/interpreter/values";

describe("Interpreter", () => {
    let interpreter: Interpreter;

    beforeEach(() => {
        interpreter = new Interpreter({ mockLLM: true });
    });

    describe("Basic Execution", () => {
        it("executes simple workflow", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent Echo {
                        model: "gpt-4o-mini"
                        temperature: 0.1
                        system: "Echo the input"
                        tools: []
                        requires: [message]
                        ensures: [echo]
                    }
                    pipeline {
                        step echo = Echo(message: input.message)
                    }
                    verify {
                        terminates_within: 10s
                        confidence_threshold: 0.8
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            expect(ast).not.toBeNull();

            const result = await interpreter.interpret(ast!, { message: "Hello" });
            expect(result).toBeDefined();
        });

        it("passes input through pipeline", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A {
                        model: "gpt-4o-mini"
                        system: "Agent A"
                        requires: [value]
                        ensures: [result]
                    }
                    agent B {
                        model: "gpt-4o-mini"
                        system: "Agent B"
                        requires: [input]
                        ensures: [output]
                    }
                    pipeline {
                        step first = A(value: input.initial)
                        step second = B(input: first.result)
                    }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, { initial: "test" });
            expect(result).toBeDefined();
        });
    });

    describe("Parallel Execution", () => {
        it("executes parallel steps", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o-mini", system: "A" }
                    agent B { model: "gpt-4o-mini", system: "B" }
                    pipeline {
                        parallel {
                            step a = A()
                            step b = B()
                        }
                    }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, {});
            expect(result).toBeDefined();
        });
    });

    describe("Conditional Branching", () => {
        it("executes branch based on condition", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o-mini", system: "A" }
                    agent B { model: "gpt-4o-mini", system: "B" }
                    pipeline {
                        branch on input.flag {
                            when true -> step = A()
                            else -> step = B()
                        }
                    }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            // Test true branch
            const resultTrue = await interpreter.interpret(ast!, { flag: true });
            expect(resultTrue).toBeDefined();

            // Test false branch
            const resultFalse = await interpreter.interpret(ast!, { flag: false });
            expect(resultFalse).toBeDefined();
        });
    });

    describe("Evidence gates", () => {
        const workflow = `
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
                verify { terminates_within: 10s }
            }
        `;

        it("passes the original input through when acceptance and evidence checks pass", async () => {
            const { ast, errors } = parse(workflow);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, {
                category: "billing",
                ticket: { subject: "Invoice question", blocked: false },
                payload: { category: "billing", resolution: "refund" },
            });

            expect(toJavaScript(result)).toEqual({ category: "billing", resolution: "refund" });
        });

        it("fails closed and emits escalation details when evidence is missing", async () => {
            const { ast, errors } = parse(workflow);
            expect(errors).toHaveLength(0);
            const failure = new Promise<any>(resolve => interpreter.once("gate:failure", resolve));

            await expect(interpreter.interpret(ast!, {
                category: "billing",
                payload: { category: "billing" },
            })).rejects.toMatchObject({ code: "GATE_REJECTED" });

            await expect(failure).resolves.toMatchObject({
                gate: "classification",
                onFailure: "human_review",
                missingEvidence: ["input.ticket.subject"],
            });
        });

        it("rejects values outside the accepted set", async () => {
            const { ast, errors } = parse(workflow);
            expect(errors).toHaveLength(0);
            await expect(interpreter.interpret(ast!, {
                category: "other",
                ticket: { subject: "Request", blocked: false },
                payload: { category: "other" },
            })).rejects.toThrow("acceptance condition was false");
        });
    });

    describe("Agent Mock Responses", () => {
        it("returns mocked response for Classifier", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent Classifier {
                        model: "gpt-4o-mini"
                        system: "Classify"
                        requires: [input]
                        ensures: [category, confidence]
                    }
                    pipeline { step classify = Classifier(input: input.text) }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, { text: "test" });
            expect(result).toBeDefined();
            // Mock response should have category and confidence
        });

        it("returns mocked response for Router", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent Router {
                        model: "gpt-4o"
                        system: "Route"
                        requires: [category]
                        ensures: [assignee]
                    }
                    pipeline { step route = Router(category: input.cat) }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, { cat: "technical" });
            expect(result).toBeDefined();
        });
    });

    describe("Built-in Tools", () => {
        it("executes json_parse tool", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent TestAgent {
                        model: "gpt-4o-mini"
                        system: "Test"
                        tools: [json_parse]
                        requires: [json_text]
                        ensures: [parsed]
                    }
                    pipeline { step test = TestAgent(json_text: input.text) }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, { text: '{"key": "value"}' });
            expect(result).toBeDefined();
        });

        it("executes uuid_generate tool", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent TestAgent {
                        model: "gpt-4o-mini"
                        system: "Test"
                        tools: [uuid_generate]
                        requires: []
                        ensures: [uuid]
                    }
                    pipeline { step test = TestAgent() }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const result = await interpreter.interpret(ast!, {});
            expect(result).toBeDefined();
        });
    });

    describe("Error Handling", () => {
        it("handles missing agent gracefully", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    pipeline { step test = NonExistentAgent() }
                    verify { terminates_within: 10s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            await expect(interpreter.interpret(ast!, {})).rejects.toThrow("Agent 'NonExistentAgent' not found");
        });
    });
});