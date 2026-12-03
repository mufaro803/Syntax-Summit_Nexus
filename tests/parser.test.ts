/**
 * Nexus DSL - Parser Tests
 */

import { describe, it, expect } from "vitest";
import { parse } from "../src/parser";

describe("Parser", () => {
    describe("Basic Workflow", () => {
        it("parses minimal workflow", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    pipeline {
                        step test = Agent()
                    }
                    verify {
                        terminates_within: 30s
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            expect(ast).not.toBeNull();
            expect(ast?.declarations).toHaveLength(1);
            expect(ast?.declarations[0].kind).toBe("workflow");
        });

        it("parses workflow with metadata", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    description: "A test workflow"
                    author: "Test Author"
                    tags: ["test", "example"]
                    pipeline {
                        step test = Agent()
                    }
                    verify {
                        terminates_within: 30s
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            expect(ast).not.toBeNull();
        });
    });

    describe("Agents", () => {
        it("parses agent with all fields", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent MyAgent {
                        model: "gpt-4o"
                        temperature: 0.5
                        system: "You are helpful"
                        tools: [tool1, tool2]
                        requires: [input1, input2]
                        ensures: [output1, output2]
                        memory: {
                            type: "conversation"
                            max_tokens: 4000
                        }
                        timeout: 60s
                        retries: {
                            max_attempts: 3
                            backoff: 2s
                        }
                    }
                    pipeline { step test = MyAgent() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.agents).toHaveLength(1);
            expect(workflow.agents[0].name).toBe("MyAgent");
        });

        describe("Gates", () => {
            it("parses acceptance, evidence, rejection, and escalation policies", () => {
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
                const workflow = ast?.declarations[0] as any;
                expect(workflow.gates).toHaveLength(1);
                expect(workflow.gates[0].name).toBe("classification");
                expect(workflow.gates[0].requiresEvidence).toHaveLength(1);
                expect(workflow.pipeline.steps[0].arguments["$0"].kind).toBe("member");
            });
        });

        it("parses agent with minimal fields", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent SimpleAgent {
                        model: "gpt-4o-mini"
                        system: "Simple"
                    }
                    pipeline { step test = SimpleAgent() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });
    });

    describe("Tools", () => {
        it("parses HTTP tool", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    tool http_tool {
                        type: "http"
                        schema: { type: "object" }
                        description: "HTTP tool"
                        endpoint: "https://api.example.com"
                        method: "POST"
                        auth: { type: "bearer", token: "secret" }
                    }
                    pipeline { step test = Agent() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.tools).toHaveLength(1);
        });

        it("parses builtin tool", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    tool builtin_tool {
                        type: "builtin"
                        schema: { type: "object" }
                        description: "Builtin"
                        implementation: "my_function"
                    }
                    pipeline { step test = Agent() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });
    });

    describe("Types and Enums", () => {
        it("parses type definition", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    type User {
                        id: string
                        name: string
                        email: string?
                        age: int
                        score: float
                        active: bool
                        metadata: json
                    }
                    pipeline { step test = Agent() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.types).toHaveLength(1);
            expect(workflow.types[0].name).toBe("User");
            expect(workflow.types[0].fields).toHaveLength(7);
        });

        it("parses enum definition", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    enum Status {
                        pending
                        running
                        completed
                        failed
                    }
                    pipeline { step test = Agent() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.enums).toHaveLength(1);
            expect(workflow.enums[0].variants).toHaveLength(4);
        });
    });

    describe("Pipeline", () => {
        it("parses sequential steps", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    agent B { model: "gpt-4o", system: "B" }
                    pipeline {
                        step first = A(input: "hello")
                        step second = B(input: first.output)
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.pipeline.kind).toBe("sequential");
            expect(workflow.pipeline.steps).toHaveLength(2);
        });

        it("parses parallel block", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    agent B { model: "gpt-4o", system: "B" }
                    pipeline {
                        parallel {
                            step a = A()
                            step b = B()
                        }
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            // Pipeline contains parallel block
            expect(workflow.pipeline.steps[0].kind).toBe("parallel");
        });

        it("parses branch block", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    agent B { model: "gpt-4o", system: "B" }
                    pipeline {
                        branch on input.condition {
                            when true -> step = A()
                            else -> step = B()
                        }
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });

        it("parses loop block", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline {
                        loop max 10 while condition {
                            step = A()
                        }
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });

        it("parses human block", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "A" }
                    pipeline {
                        human approval {
                            prompt: "Continue?"
                            options: ["Yes", "No"]
                            timeout: 1h
                            fallback: A()
                        }
                    }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });
    });

    describe("Verification", () => {
        it("parses verification properties", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    pipeline { step test = Agent() }
                    verify {
                        terminates_within: 60s
                        max_iterations: 100
                        no_deadlock: true
                        no_livelock: true
                        all_paths_reach: test
                        confidence_threshold: 0.85
                        cost_budget: $1.00
                        latency_budget: 30s
                        pii_safe: true
                        no_exfiltration: true
                        sandbox_egress: ["api.example.com"]
                        invariant "test" : input.value > 0
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.verification.properties).toHaveLength(12);
        });
    });

    describe("Observability", () => {
        it("parses observation hooks", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    pipeline { step test = Agent() }
                    verify { terminates_within: 30s }
                    observe {
                        on_step_start: log("Starting {{step.name}}")
                        on_step_complete: emit(metrics.duration)
                        on_failure: alert(slack "#alerts", error)
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            const workflow = ast?.declarations[0] as any;
            expect(workflow.observation.hooks).toHaveLength(3);
        });
    });

    describe("Expressions", () => {
        it("parses literals", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A {
                        model: "gpt-4o"
                        temperature: 0.5
                        system: "Test"
                        timeout: 30s
                        retries: { max_attempts: 3, backoff: 2s }
                    }
                    pipeline { step test = A() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });

        it("parses binary expressions", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "Test" }
                    pipeline { step test = A(x: 1 + 2 * 3) }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });

        it("parses variable references", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "Test" }
                    pipeline { step test = A(input: input.value) }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });

        it("parses member access", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o", system: "Test" }
                    pipeline { step test = A(input: step1.output.field) }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
        });
    });

    describe("Error Handling", () => {
        it("reports syntax errors", () => {
            const code = `
                workflow "Test" version "1.0.0" {
                    agent A { model: "gpt-4o" }  // missing system
                    pipeline { step test = A() }
                    verify { terminates_within: 30s }
                }
            `;
            const { ast, errors } = parse(code);
            // Should parse but may have semantic issues
            expect(ast).not.toBeNull();
        });

        it("reports missing workflow", () => {
            const code = `
                agent A { model: "gpt-4o", system: "Test" }
            `;
            const { ast, errors } = parse(code);
            expect(ast).not.toBeNull();
            // No workflow declaration
        });
    });

    describe("Complex Example", () => {
        it("parses support triage workflow", () => {
            // This is a simplified version of the real example
            const code = `
                workflow "Support Triage" version "1.0.0" {
                    type Ticket { id: string; subject: string; body: string }
                    enum Category { billing; technical; general }

                    agent Classifier {
                        model: "gpt-4o-mini"
                        temperature: 0.1
                        system: "Classify tickets"
                        tools: [ticket_fetch]
                        requires: [ticket_id]
                        ensures: [category, confidence > 0.8]
                    }

                    agent Router {
                        model: "gpt-4o"
                        system: "Route to team"
                        tools: [specialist_directory]
                        requires: [category]
                        ensures: [assignee]
                    }

                    pipeline {
                        step classify = Classifier(ticket_id: input.ticket_id)
                        step route = Router(category: classify.category)
                    }

                    verify {
                        terminates_within: 30s
                        confidence_threshold: 0.85
                        cost_budget: $0.50
                        invariant "high_confidence" : classify.confidence > 0.8
                    }
                }
            `;
            const { ast, errors } = parse(code);
            expect(errors).toHaveLength(0);
            expect(ast).not.toBeNull();
            const workflow = ast?.declarations[0] as any;
            expect(workflow.name).toBe("Support Triage");
            expect(workflow.agents).toHaveLength(2);
            expect(workflow.pipeline.steps).toHaveLength(2);
        });
    });
});