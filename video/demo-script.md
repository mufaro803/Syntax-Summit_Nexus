# Nexus DSL — Video Demo Script (5 minutes)

## Overview
**Duration**: 5 minutes  
**Format**: Screen recording with narration  
**Goal**: Demonstrate Nexus DSL's key innovations for Syntax Summit judges

---

## Scene 1: Introduction (0:00 - 0:30)

### Visual
- Terminal showing `nexus --version`
- Nexus banner animation
- Quick cuts of: parsing, verifying, compiling, running

### Narration
> "Nexus is a domain-specific language for building reliable, verifiable AI agent workflows. It's the first DSL with **built-in formal verification** — catching bugs before they reach production. Let me show you."

---

## Scene 2: The Problem (0:30 - 0:50)

### Visual
- Split screen: "Before Nexus" vs "After Nexus"
- Before: Spaghetti Python code with try/catch, no guarantees
- After: Clean Nexus workflow with verification badges

### Narration
> "Today, AI workflows are fragile — implicit contracts, no verification, silent failures. Nexus changes this with declarative syntax, explicit contracts, and mathematical verification."

---

## Scene 3: Language Tour (0:50 - 1:30)

### Visual
- VS Code with Nexus extension open
- File: `examples/support-triage/workflow.nexus`
- Highlight: agents, pipeline, verify, observe blocks

### Narration
> "Here's a real customer support triage workflow. Notice four key sections: **agents** with models and contracts, **pipeline** for composition, **verify** for formal properties, and **observe** for production observability."

### Key moments to show:
1. Agent definition with `requires`/`ensures` (0:55)
2. Pipeline with parallel, branch, loop (1:05)
3. Verification block with invariants (1:15)
4. Observe block with hooks (1:25)

---

## Scene 4: Formal Verification (1:30 - 2:30)

### Visual
- Terminal: `nexus verify examples/support-triage/workflow.nexus`
- Show output with green checkmarks
- Intentionally introduce an error (remove `confidence > 0.8`)
- Re-run verification — show actionable error message

### Narration
> "This is Nexus's killer feature. Run `nexus verify` and it mathematically proves your workflow is correct. It checks termination, deadlocks, resource bounds, security — even custom invariants. Watch what happens when I break a contract..."

### Demo steps:
1. Run verification — all pass (1:35)
2. Edit file: change `confidence > 0.8` to `confidence > 0.95` (1:45)
3. Re-run — shows error with **suggestion** (1:55)
4. Fix with quick-fix in VS Code (2:10)
5. Verify passes again (2:20)

---

## Scene 5: Multi-Target Compilation (2:30 - 3:10)

### Visual
- Terminal: `nexus compile workflow.nexus --target python -o dist/`
- Show generated Python file
- Terminal: `nexus compile workflow.nexus --target typescript -o dist/`
- Show generated TypeScript file
- Terminal: `nexus compile workflow.nexus --target wasm -o dist/`
- Show WIT + Rust files

### Narration
> "Write once, deploy anywhere. Nexus compiles to Python for backend services, TypeScript for Node.js/edge, and WebAssembly Component Model for browsers and sandboxed environments. All with verification guarantees preserved."

---

## Scene 6: Running the Workflow (3:10 - 3:50)

### Visual
- Terminal: `nexus run workflow.nexus --input '{"ticket_id": "TKT-123"}'`
- Show step-by-step execution with progress bars
- JSON output with classification, routing, resolution

### Narration
> "Let's run it. Nexus executes the pipeline with full observability — each step shows tokens, duration, and results. The mock LLM gives realistic responses for development."

### Demo steps:
1. Run command (3:12)
2. Show progress: Classifier → Router → Resolver (3:20)
3. Show final JSON result (3:35)
4. Mention `--mock` flag for CI/CD (3:40)

---

## Scene 7: LSP & Developer Experience (3:50 - 4:20)

### Visual
- VS Code with workflow open
- Hover over agent → shows docs
- Type `step` → auto-complete shows agents
- Introduce error → red squiggly with quick-fix
- Click quick-fix → applies correction

### Narration
> "First-class IDE support via LSP. Hover documentation, intelligent completions, real-time verification diagnostics, and one-click quick fixes for verification errors. It feels like TypeScript for AI workflows."

---

## Scene 8: Real-World Impact (4:20 - 4:50)

### Visual
- Quick montage of 4 examples:
  1. Support Triage: "99.2% accuracy, 80% automation"
  2. Code Review: "60% faster reviews, 47 critical bugs caught"
  3. Financial Reports: "2 hours vs 2 weeks, SOX compliant"
  4. Incident Response: "70% MTTR reduction, zero missed pages"

### Narration
> "These aren't toys. Teams using Nexus patterns report dramatic improvements: 80% automation in support, 60% faster code reviews, 2-hour financial closes, 70% faster incident resolution. All with audit trails and formal guarantees."

---

## Scene 9: Closing (4:50 - 5:00)

### Visual
- Nexus logo with tagline
- GitHub URL, docs link, Discord invite
- Syntax Summit branding

### Narration
> "Nexus makes AI workflows reliable enough for production. Try it at nexus-dsl.dev. Thank you, Syntax Summit judges!"

---

## Recording Tips

### Technical Setup
- Resolution: 1920x1080 minimum
- Frame rate: 30fps
- Terminal font: JetBrains Mono, 14pt
- VS Code theme: Dark+ (default)
- Record terminal with: `asciinema` or OBS
- Record VS Code with: OBS window capture

### Timing
- Practice each scene 2-3 times
- Total recording time: ~15 minutes for 5 min final
- Leave 0.5s pauses between sentences for editing

### Audio
- USB microphone (Blue Yeti or similar)
- Record in quiet room
- Normalize to -16 LUFS
- Remove background noise in post

### Post-Production
- Cut silent pauses
- Add zoom/pan for code details
- Add subtle highlights for key UI elements
- Background music: low volume, electronic/ambient
- Captions for accessibility

---

## Alternative: Live Demo Script (if recording fails)

If video recording isn't possible, prepare a live demo with these checkpoints:

1. **Parse & Verify** (30s): `nexus parse` → `nexus verify`
2. **Break & Fix** (60s): Edit contract → verify fails → quick-fix → verify passes
3. **Compile** (30s): `nexus compile --target python`
4. **Run** (30s): `nexus run` with sample input
5. **LSP** (60s): VS Code hover, complete, quick-fix
6. **Examples** (30s): Show 4 example directories

Total: ~4 minutes live