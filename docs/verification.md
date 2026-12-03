# Nexus Verification Guide

## Overview

Nexus includes a built-in formal verification engine that automatically checks workflows for correctness, safety, and compliance properties. Verification runs at compile-time and can also be enforced at runtime.

## Verification Properties

### Termination Guarantees

```nexus
verify {
    terminates_within: 60s        // Max execution time
    max_iterations: 100           // Max loop iterations
}
```

**What it checks**:
- All loops have statically determinable bounds
- No infinite recursion in agent calls
- Pipeline depth is bounded
- Estimated execution time within budget

**Common violations**:
- Loops with dynamic bounds
- Recursive agent invocations
- Unbounded parallel fan-out

### Safety Properties

```nexus
verify {
    no_deadlock: true             // No circular wait conditions
    no_livelock: true             // Progress guaranteed
    all_paths_reach: final_step   // All branches reach terminal
}
```

**What it checks**:
- Control flow graph has no deadlock cycles in parallel branches
- No livelock in loops (progress metric decreases)
- Every execution path reaches a terminating step
- No unreachable code

### Quality Guarantees

```nexus
verify {
    confidence_threshold: 0.85    // Minimum agent confidence
    cost_budget: $1.00            // Max estimated cost
    latency_budget: 30s           // Max estimated latency
}
```

**What it checks**:
- Agent models can achieve confidence threshold
- Estimated token usage within cost budget
- Critical path latency within budget
- Budget calculations use current model pricing

### Security Properties

```nexus
verify {
    pii_safe: true                // No PII leakage
    no_exfiltration: true         // No unauthorized data egress
    sandbox_egress: ["api.example.com"]  // Allowed endpoints
}
```

**What it checks**:
- Data flow analysis for PII (emails, SSNs, keys, etc.)
- All HTTP tools use allowed endpoints
- No dynamic URL construction from untrusted input
- Secrets not logged or included in outputs
- Prompt injection resistance in system prompts

### Contract Verification

```nexus
agent MyAgent {
    requires: [input1, input2]    // Preconditions
    ensures: [output1, output2]   // Postconditions
}
```

**What it checks**:
- All `requires` variables provided by pipeline
- All `ensures` variables produced by agent
- Type compatibility between steps
- Null safety for optional fields

### Custom Invariants

```nexus
verify {
    invariant "high_urgency_escalates" :
        classify.urgency == "critical" implies route.priority == "P1"

    invariant "enterprise_sla" :
        input.customer_tier == "enterprise" implies route.sla <= 4h

    invariant "budget_respected" :
        sum(steps.cost) <= $10.00
}
```

**What it checks**:
- Invariant expressions evaluated over all paths
- Quantified expressions (forall, exists) checked
- Temporal properties (eventually, always) for loops

## Verification Methods

### Static Analysis (Default)

Fast, compile-time analysis using:
- Control flow graph construction
- Abstract interpretation
- Data flow analysis
- Type checking

```bash
nexus verify workflow.nexus
```

### Model Checking

Exhaustive state exploration for finite-state workflows:

```bash
nexus verify workflow.nexus --method model-checking
```

### Symbolic Execution

Path-sensitive analysis with symbolic values:

```bash
nexus verify workflow.nexus --method symbolic
```

### Runtime Verification

Enforce properties during execution:

```nexus
verify {
    // These are checked at runtime
    invariant "runtime_check" : expression
}
```

## Interpreting Results

### Exit Codes

- `0` - All checks passed
- `1` - Errors found (verification failed)
- `2` - Warnings only
- `3` - Internal error

### Output Format

```
Verification Results for workflow.nexus
========================================

[PASS] Control Flow Analysis
   - Termination: PASS (max 45s estimated)
   - Deadlock Freedom: PASS
   - Reachability: PASS (all 12 paths reach terminal)

[PASS] Type Checking
   - All expressions type-safe
   - Contract compatibility: PASS

[WARN] Resource Analysis
   - Cost: $0.87 (budget $1.00) - PASS
   - Latency: 28s (budget 30s) - PASS
   - Warning: Close to latency budget

[FAIL] Security Analysis
   - PII Safe: PASS
   - Egress Control: FAIL
     Tool "external_api" calls unverified endpoint "api.unknown.com"
     Suggestion: Add to sandbox_egress allowlist

[PASS] Custom Invariants
   - high_urgency_escalates: PASS
   - enterprise_sla: PASS

Summary: 1 ERROR, 1 WARNING
```

## Fixing Common Violations

### Deadlock in Parallel

```nexus
// Bad: Potential deadlock
parallel {
    step a = Agent1(input: shared_resource)
    step b = Agent2(input: shared_resource)
}

// Good: No shared mutable state
parallel {
    step a = Agent1(input: copy_resource_a)
    step b = Agent2(input: copy_resource_b)
}
```

### Unbounded Loop

```nexus
// Bad: Dynamic bound
loop max items.length while condition { ... }

// Good: Constant bound
loop max 100 while condition { ... }

// Good: Bounded expression
loop max min(items.length, 50) while condition { ... }
```

### Egress Violation

```nexus
// Bad: Dynamic endpoint
tool dynamic_api {
    type: "http"
    endpoint: input.user_provided_url  // Unverified!
}

// Good: Allowlisted endpoints
verify {
    sandbox_egress: ["api.stripe.com", "api.github.com"]
}

tool stripe_api {
    type: "http"
    endpoint: "https://api.stripe.com/v1/charges"
}
```

### Confidence Threshold

```nexus
// Bad: Weak model for critical task
agent CriticalDecision {
    model: "gpt-3.5-turbo"
    ensures: [confidence > 0.95]
}

// Good: Strong model or validation
agent CriticalDecision {
    model: "gpt-4o"
    ensures: [confidence > 0.95]
}

// Good: Add validation step
pipeline {
    step decide = CriticalDecision(...)
    step validate = Validator(input: decide, threshold: 0.95)
}
```

## Advanced Verification

### Compositional Verification

Verify agents independently, then compose:

```bash
nexus verify-agent SecurityAnalyzer --workflow workflow.nexus
```

### Incremental Verification

Only re-verify changed parts:

```bash
nexus verify workflow.nexus --incremental --since last-commit
```

### Verification with Assumptions

```nexus
verify {
    assume "external_api_available" : true
    assume "model_performance" : "gpt-4o achieves 0.9 confidence"
}
```

### Proof Export

Export verification proofs for audit:

```bash
nexus verify workflow.nexus --proof-format json --proof-output proofs/
```

Generates machine-checkable proof certificates.

## CI/CD Integration

### GitHub Actions

```yaml
- name: Verify Nexus Workflows
  run: |
    nexus verify examples/**/workflow.nexus
```

### GitLab CI

```yaml
verify:
  script:
    - nexus verify $WORKFLOW_FILE
  artifacts:
    reports:
      sast: verification-results.json
```

### Pre-commit Hook

```yaml
- repo: local
  hooks:
    - id: nexus-verify
      name: Verify Nexus Workflows
      entry: nexus verify
      language: system
      files: '\.nexus$'
```

## Verification API

```typescript
import { VerificationEngine } from "nexus-dsl";

const engine = new VerificationEngine(workflowAst);
const result = await engine.verify();

if (!result.passed) {
    for (const violation of result.violations) {
        console.error(`${violation.severity}: ${violation.message}`);
    }
}
```

## Best Practices

1. **Run verification early** - In editor via LSP, in CI on every commit
2. **Start strict** - Enable all checks, relax only with justification
3. **Document assumptions** - Use `assume` for external dependencies
4. **Monitor budgets** - Set realistic cost/latency budgets
5. **Review warnings** - They often indicate design issues
6. **Export proofs** - For compliance and audit trails
7. **Test edge cases** - Verification finds bugs tests miss

## Troubleshooting

### Verification Timeout

```bash
nexus verify workflow.nexus --timeout 120s
```

### Memory Issues

```bash
nexus verify workflow.nexus --max-paths 5000 --max-depth 50
```

### False Positives

```nexus
// Suppress specific check with justification
verify {
    // suppress: deadlock-check
    // reason: Shared resource is read-only, verified manually
    no_deadlock: true
}
```

## Further Reading

- [Language Guide](./language-guide.md)
- [Compiler Guide](./compiler.md)
- [LSP Guide](./lsp.md)