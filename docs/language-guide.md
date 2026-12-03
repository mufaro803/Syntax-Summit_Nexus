# Nexus DSL Language Guide

## Overview

Nexus is a domain-specific language for defining, composing, and verifying AI agent workflows. It combines declarative syntax with formal verification to make complex multi-agent systems reliable, auditable, and maintainable.

## Quick Start

```nexus
workflow "Hello World" version "1.0.0" {
    agent Greeter {
        model: "gpt-4o-mini"
        system: "Greet the user warmly"
        tools: []
        requires: [name]
        ensures: [greeting]
    }

    pipeline {
        step greet = Greeter(name: input.name)
    }

    verify {
        terminates_within: 10s
        confidence_threshold: 0.8
    }
}
```

Run with: `nexus run examples/hello.nexus --input '{"name": "World"}'`

## Language Structure

### Workflow Definition

```nexus
workflow "Workflow Name" version "1.0.0" {
    // Metadata (optional)
    description: "What this workflow does"
    author: "Team Name"
    tags: ["tag1", "tag2"]

    // Type definitions
    type MyType { ... }
    enum MyEnum { ... }

    // Agent definitions
    agent MyAgent { ... }

    // Runtime evidence gates
    gate approval { ... }

    // Tool definitions
    tool MyTool { ... }

    // Pipeline (required)
    pipeline { ... }

    // Verification (required)
    verify { ... }

    // Observability (optional)
    observe { ... }
}
```

## Core Concepts

### Agents

Agents are the primary computational units. Each agent wraps an LLM with specific configuration:

```nexus
agent AgentName {
    model: "gpt-4o"           // Required: LLM model
    temperature: 0.1          // Optional: sampling temperature (0-2)
    system: "System prompt"   // Required: System instructions
    tools: [tool1, tool2]     // Optional: Available tools
    requires: [input1, input2] // Optional: Preconditions
    ensures: [output1, output2] // Optional: Postconditions
    memory: {                 // Optional: Memory configuration
        type: "conversation"
        max_tokens: 4000
    }
    timeout: 30s              // Optional: Execution timeout
    retries: {                // Optional: Retry policy
        max_attempts: 3
        backoff: 2s
    }
}
```

**Model Options**: `gpt-4o`, `gpt-4o-mini`, `gpt-4-turbo`, `gpt-3.5-turbo`, `claude-3-opus`, `claude-3-sonnet`, `claude-3-haiku`

**Memory Types**:
- `none` - No memory
- `conversation` - Full conversation history
- `summary` - Summarized history
- `vector` - Vector embeddings for RAG
- `hybrid` - Combination

### Tools

Tools extend agents with external capabilities:

```nexus
tool ToolName {
    type: "function" | "http" | "builtin"
    schema: { ... }           // JSON Schema for inputs
    description: "What this tool does"

    // For HTTP tools:
    endpoint: "https://api.example.com/..."
    method: "POST"
    auth: { type: "bearer", token: "{{TOKEN}}" }

    // For function tools:
    implementation: "function_name"
}
```

### Pipeline

The pipeline defines the workflow execution flow:

```nexus
pipeline {
    // Sequential steps (default)
    step step_name = AgentName(arg1: value1, arg2: value2)

    // Parallel execution
    parallel {
        step a = Agent1(...)
        step b = Agent2(...)
    }

    // Conditional branching
    branch on condition {
        when expr -> step = Agent(...)
        else -> step = OtherAgent(...)
    }

    // Loops with termination guarantees
    loop max 10 while condition {
        step = Agent(...)
    }

    // Human-in-the-loop
    human approval_name {
        prompt: "Approve this action?"
        options: ["Approve", "Reject", "Defer"]
        timeout: 1h
        fallback: FallbackAgent()
    }
}
```

### Evidence Gates

Gates check conditions and required evidence at runtime. A successful gate
passes its input through unchanged; a failed gate stops execution. The
`gate:failure` interpreter event includes the configured failure policy so an
application can route the rejected item for human review.

```nexus
gate classification {
    accepts: input.category in [billing, technical, account, general]
    requires_evidence: [input.ticket.subject, input.ticket.body]
    rejects_if: input.ticket.blocked
    on_failure: human_review
}

pipeline {
    step checked = classification(input.ticket)
    step resolve = Resolver(ticket: checked)
}
```

`accepts` must evaluate to a truthy value. Every `requires_evidence` expression
must resolve to a non-null value, and a truthy `rejects_if` rejects the input.
When `on_failure: human_review` is set, the runtime fails closed and emits the
`gate:failure` event; the embedding application is responsible for handling
that event and arranging review.

### Verification

Verification properties are automatically checked:

```nexus
verify {
    // Termination
    terminates_within: 60s
    max_iterations: 100

    // Safety
    no_deadlock: true
    no_livelock: true
    all_paths_reach: final_step

    // Quality
    confidence_threshold: 0.85
    cost_budget: $1.00
    latency_budget: 30s

    // Security
    pii_safe: true
    no_exfiltration: true
    sandbox_egress: ["api.example.com"]

    // Custom invariants
    invariant "name" : expression
}
```

### Observability

Hooks for monitoring and alerting:

```nexus
observe {
    on_step_start: log("Starting {{step.name}}")
    on_step_complete: emit(metrics.duration, metrics.tokens)
    on_step_failure: alert(slack "#alerts", { error: error.message })
    on_workflow_complete: emit(metrics.total_duration)
    on_verification_failure: alert(pagerduty, { violations: violations })
}
```

## Expressions

### Literals
```nexus
"string"          // String
42                // Integer
3.14              // Float
true              // Boolean
30s               // Duration (ms, s, m, h, d)
$10.50            // Currency (USD)
```

### Variables
```nexus
input.name                    // Workflow input
step_name.output.field       // Step output
agent.config.property        // Agent config
```

### Operators
```nexus
// Arithmetic
a + b, a - b, a * b, a / b, a % b

// Comparison
a == b, a != b, a < b, a > b, a <= b, a >= b

// Logical
a and b, a or b, not a

// Nullish coalescing
a ?? default

// Optional chaining
obj?.field
```

### Collections
```nexus
[1, 2, 3]                    // Array
{key: "value"}               // Object
items.map(x -> x * 2)        // Map
items.filter(x -> x > 0)     // Filter
items.reduce(0, (a, x) -> a + x)  // Reduce
```

### Pattern Matching
```nexus
match value {
    Category.billing -> "route_to_billing"
    Category.technical -> "route_to_tech"
    _ -> "route_to_general"
}
```

### Lambdas
```nexus
(x, y) -> x + y
(x: int) -> x * 2
```

## Types

### Primitive Types
- `string`
- `int`
- `float`
- `bool`
- `duration`
- `currency`
- `json`

### Custom Types
```nexus
type User {
    id: string
    name: string
    email: string
    tier: Tier
    metadata: json?
}

enum Tier {
    free
    pro
    enterprise
}
```

## Compilation Targets

Nexus compiles to multiple targets:

### Python
```bash
nexus compile workflow.nexus --target python -o output/
# Generates: workflow.py with async execution
```

### TypeScript
```bash
nexus compile workflow.nexus --target typescript -o output/
# Generates: workflow.ts with Nexus runtime
```

### WebAssembly
```bash
nexus compile workflow.nexus --target wasm -o output/
# Generates: workflow.wasm component
```

## CLI Commands

```bash
# Parse and validate
nexus parse workflow.nexus

# Run workflow
nexus run workflow.nexus --input '{"key": "value"}'

# Compile
nexus compile workflow.nexus --target python -o ./dist

# Verify only
nexus verify workflow.nexus

# Start LSP server
nexus lsp

# REPL
nexus repl
```

## Best Practices

1. **Always define requires/ensures** - Enables verification
2. **Use specific models** - Match model to task complexity
3. **Set timeouts** - Prevent hanging workflows
4. **Define verification properties** - Catch issues early
5. **Use observability hooks** - Enable monitoring
6. **Keep agents focused** - Single responsibility
7. **Version your workflows** - Track changes
8. **Test with mock LLM** - Fast iteration

## Examples

See `examples/` directory for real-world workflows:
- `support-triage/` - Customer support automation
- `code-review/` - Multi-agent code review
- `financial-report/` - SOX-compliant reporting
- `incident-response/` - SRE incident automation

## Verification Details

The verification engine checks:

1. **Control Flow**: Termination, deadlocks, reachability
2. **Data Flow**: Types, initialization, contracts
3. **Resources**: Cost, latency, token estimates
4. **Security**: PII, exfiltration, injection
5. **Custom Invariants**: User-defined properties

Run verification: `nexus verify workflow.nexus`

## LSP Features

The Language Server provides:
- Real-time diagnostics
- Auto-completion
- Hover documentation
- Go to definition
- Find references
- Document symbols
- Code actions (quick fixes)

Install VS Code extension for full IDE support.

## Contributing

See CONTRIBUTING.md for development setup and contribution guidelines.