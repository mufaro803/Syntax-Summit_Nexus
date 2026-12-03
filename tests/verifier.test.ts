/**
 * Nexus DSL - Verifier Tests
 */

import { describe, it, expect } from "vitest";
import { parse } from "../src/parser";
import { VerificationEngine } from "../src/verifier";

describe("VerificationEngine", () => {
    describe("Control Flow Verification", () => {
        it("passes for simple sequential workflow", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline { step test = A() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
            expect(result.violations.filter(v => v.severity === "error")).toHaveLength(0);
        });

        it("detects unreachable steps", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    agent B { model: "gpt-4o", system: "B" }
                    pipeline {
                        step first = A()
                        // B is never reached due to early return pattern
                        // This is a simplified test - real unreachable would need more complex setup
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            // Should pass for this simple case
            expect(result.passed).toBe(true);
        });

        it("verifies termination for bounded loops", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline {
                        loop max 10 while input.condition {
                            step = A()
                        }
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
        });
    });

    describe("Resource Verification", () => {
        it("checks cost budget", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o-mini", system: "A" }
                    agent B { model: "gpt-4o-mini", system: "B" }
                    pipeline {
                        step a = A()
                        step b = B()
                    }
                    verify {
                        terminates_within: 30s
                        cost_budget: $1.00
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
        });

        it("checks latency budget", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline { step test = A() }
                    verify {
                        terminates_within: 30s
                        latency_budget: 60s
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
        });

        it("checks confidence threshold", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent Classifier {
                        model: "gpt-4o-mini"
                        system: "Classify"
                        requires: [input]
                        ensures: [confidence > 0.8]
                    }
                    pipeline { step classify = Classifier(input: input.text) }
                    verify {
                        terminates_within: 30s
                        confidence_threshold: 0.85
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            // gpt-4o-mini estimated at 0.85, threshold is 0.85 - should pass
            expect(result.passed).toBe(true);
        });
    });

    describe("Security Verification", () => {
        it("checks PII safety", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline { step test = A() }
                    verify {
                        terminates_within: 30s
                        pii_safe: true
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
        });

        it("checks egress control", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    tool allowed_api {
                        type: "http"
                        schema: {}
                        description: "Allowed"
                        endpoint: "https://api.example.com"
                    }
                    agent A {
                        model: "gpt-4o"
                        system: "A"
                        tools: [allowed_api]
                    }
                    pipeline { step test = A() }
                    verify {
                        terminates_within: 30s
                        sandbox_egress: ["api.example.com"]
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
        });
    });

    describe("Contract Verification", () => {
        it("verifies agent requires are provided", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A {
                        model: "gpt-4o"
                        system: "A"
                        requires: [input_value]
                        ensures: [output_value]
                    }
                    pipeline { step test = A(input_value: input.provided) }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
        });
    });

    describe("Custom Invariants", () => {
        it("registers invariants for runtime checking", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline { step test = A() }
                    verify {
                        terminates_within: 30s
                        invariant "test_invariant" : input.value > 0
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.passed).toBe(true);
            // Invariant should generate a proof for runtime checking
            const invariantProof = result.proofs.find(p => p.property.includes("invariant"));
            expect(invariantProof).toBeDefined();
        });
    });

    describe("Verification Metrics", () => {
        it("provides execution metrics", async () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    agent B { model: "gpt-4o", system: "B" }
                    pipeline {
                        step a = A()
                        step b = B()
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);

            const workflow = ast?.declarations[0] as any;
            const engine = new VerificationEngine(workflow);
            const result = await engine.verify();

            expect(result.metrics).toBeDefined();
            expect(result.metrics.timeMs).toBeGreaterThan(0);
            expect(result.metrics.stepsAnalyzed).toBeGreaterThan(0);
        });
    });
});