#!/usr/bin/env node
/**
 * Nexus DSL - Command Line Interface
 * Main entry point for the Nexus compiler, interpreter, and tools
 */

import { Command } from "commander";
import { parse } from "./parser";
import { Interpreter } from "./interpreter";
import { Compiler } from "./compiler";
import { VerificationEngine } from "./verifier";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "fs";
import { join, dirname, basename, extname } from "path";
import chalk from "chalk";
import ora from "ora";
import boxen from "boxen";
import gradient from "gradient-string";

const program = new Command();

// Version from package.json
const packageJson = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf-8"));
const VERSION = packageJson.version;

// ============================================================================
// Banner & Helpers
// ============================================================================

function printBanner(): void {
    const banner = gradient("cyan", "magenta")(`
    ╔══════════════════════════════════════╗
    ║           NEXUS DSL v${VERSION}           ║
    ║   Declarative AI Workflow Language   ║
    ╚══════════════════════════════════════╝
    `);
    console.log(banner);
}

function printError(message: string): void {
    console.error(chalk.red("[ERROR]") + " " + message);
}

function printSuccess(message: string): void {
    console.log(chalk.green("[OK]") + " " + message);
}

function printWarning(message: string): void {
    console.log(chalk.yellow("[WARN]") + " " + message);
}

function printInfo(message: string): void {
    console.log(chalk.blue("[INFO]") + " " + message);
}

// ============================================================================
// Parse Command
// ============================================================================

program
    .command("parse")
    .description("Parse and validate a Nexus workflow file")
    .argument("<file>", "Path to .nexus file")
    .option("-j, --json", "Output AST as JSON")
    .action(async (file: string, options: { json?: boolean }) => {
        const spinner = ora("Parsing workflow...").start();

        try {
            const code = readFileSync(file, "utf-8");
            const { ast, errors } = parse(code, file);

            if (errors.length > 0) {
                spinner.fail("Parse failed");
                for (const error of errors) {
                    printError(`${error.message} (line ${error.line}, col ${error.column})`);
                }
                process.exit(1);
            }

            spinner.succeed("Parse successful");

            if (options.json && ast) {
                console.log(JSON.stringify(ast, null, 2));
            } else if (ast) {
                printInfo(`Workflow: ${(ast.declarations.find(d => d.kind === "workflow") as any)?.name || "unknown"}`);
                printInfo(`Declarations: ${ast.declarations.length}`);
            }
        } catch (error) {
            spinner.fail("Error");
            printError(String(error));
            process.exit(1);
        }
    });

// ============================================================================
// Run Command
// ============================================================================

program
    .command("run")
    .description("Execute a Nexus workflow")
    .argument("<file>", "Path to .nexus file")
    .option("-i, --input <json>", "Input JSON string or @file")
    .option("-o, --output <file>", "Output file (default: stdout)")
    .option("--mock", "Use mock LLM responses (default: true)", true)
    .action(async (file: string, options: { input?: string; output?: string; mock?: boolean }) => {
        const spinner = ora("Running workflow...").start();

        try {
            const code = readFileSync(file, "utf-8");
            const { ast, errors } = parse(code, file);

            if (errors.length > 0) {
                spinner.fail("Parse failed");
                for (const error of errors) {
                    printError(`${error.message} (line ${error.line}, col ${error.column})`);
                }
                process.exit(1);
            }

            if (!ast) {
                spinner.fail("No AST generated");
                process.exit(1);
            }

            // Parse input
            let input: Record<string, any> = {};
            if (options.input) {
                if (options.input.startsWith("@")) {
                    input = JSON.parse(readFileSync(options.input.slice(1), "utf-8"));
                } else {
                    input = JSON.parse(options.input);
                }
            }

            // Run interpreter
            const interpreter = new Interpreter({ mockLLM: options.mock });
            const result = await interpreter.interpret(ast, input);

            spinner.succeed("Workflow completed");

            // Output result
            const output = JSON.stringify(result, null, 2);
            if (options.output) {
                writeFileSync(options.output, output);
                printSuccess(`Output written to ${options.output}`);
            } else {
                console.log(output);
            }
        } catch (error) {
            spinner.fail("Execution failed");
            printError(String(error));
            process.exit(1);
        }
    });

// ============================================================================
// Compile Command
// ============================================================================

program
    .command("compile")
    .description("Compile a Nexus workflow to target language")
    .argument("<file>", "Path to .nexus file")
    .option("-t, --target <target>", "Target language: python, typescript, wasm", "python")
    .option("-o, --output <dir>", "Output directory", "./dist")
    .option("--runtime <path>", "Custom runtime import path")
    .action(async (file: string, options: { target: string; output: string; runtime?: string }) => {
        const spinner = ora(`Compiling to ${options.target}...`).start();

        try {
            const code = readFileSync(file, "utf-8");
            const { ast, errors } = parse(code, file);

            if (errors.length > 0) {
                spinner.fail("Parse failed");
                for (const error of errors) {
                    printError(`${error.message} (line ${error.line}, col ${error.column})`);
                }
                process.exit(1);
            }

            if (!ast) {
                spinner.fail("No AST generated");
                process.exit(1);
            }

            // Find workflow
            const workflowDecl = ast.declarations.find(d => d.kind === "workflow");
            if (!workflowDecl) {
                spinner.fail("No workflow found in file");
                process.exit(1);
            }

            // Compile
            const compiler = new Compiler();
            const result = await compiler.compile(workflowDecl, {
                target: options.target as any,
                outputDir: options.output,
                runtimeImport: options.runtime,
            });

            // Ensure output directory exists
            mkdirSync(options.output, { recursive: true });

            // Write files
            for (const [filename, content] of result.files) {
                const filepath = join(options.output, filename);
                mkdirSync(dirname(filepath), { recursive: true });
                writeFileSync(filepath, content);
            }

            spinner.succeed(`Compiled to ${options.output}`);
            printInfo(`Main file: ${result.mainFile}`);
            printInfo(`Entry point: ${result.entryPoint}`);
        } catch (error) {
            spinner.fail("Compilation failed");
            printError(String(error));
            process.exit(1);
        }
    });

// ============================================================================
// Verify Command
// ============================================================================

program
    .command("verify")
    .description("Run formal verification on a workflow")
    .argument("<file>", "Path to .nexus file")
    .option("--method <method>", "Verification method: static, model-checking, symbolic", "static")
    .option("--timeout <ms>", "Timeout in milliseconds", "30000")
    .option("--max-paths <n>", "Max paths to explore", "10000")
    .option("--json", "Output results as JSON")
    .action(async (file: string, options: { method: string; timeout: string; maxPaths: string; json?: boolean }) => {
        const spinner = ora("Running verification...").start();

        try {
            const code = readFileSync(file, "utf-8");
            const { ast, errors } = parse(code, file);

            if (errors.length > 0) {
                spinner.fail("Parse failed");
                for (const error of errors) {
                    printError(`${error.message} (line ${error.line}, col ${error.column})`);
                }
                process.exit(1);
            }

            if (!ast) {
                spinner.fail("No AST generated");
                process.exit(1);
            }

            // Find workflows
            const workflows = ast.declarations.filter(d => d.kind === "workflow");
            if (workflows.length === 0) {
                spinner.fail("No workflows found");
                process.exit(1);
            }

            let allPassed = true;
            const allResults: any[] = [];

            for (const workflow of workflows) {
                const engine = new VerificationEngine(workflow, {
                    checkTermination: true,
                    checkDeadlock: true,
                    checkLivelock: true,
                    checkReachability: true,
                    checkTypes: true,
                    checkContracts: true,
                    checkResources: true,
                    checkSecurity: true,
                    checkInvariants: true,
                    maxPaths: parseInt(options.maxPaths),
                    maxDepth: 100,
                    timeoutMs: parseInt(options.timeout),
                });

                const result = await engine.verify();
                allResults.push({ workflow: workflow.name, ...result });

                if (!result.passed) {
                    allPassed = false;
                }
            }

            if (options.json) {
                console.log(JSON.stringify(allResults, null, 2));
            } else {
                // Pretty print results
                for (const result of allResults) {
                    console.log(boxen(
                        `Workflow: ${result.workflow}\n` +
                        `Status: ${result.passed ? chalk.green("PASSED") : chalk.red("FAILED")}\n` +
                        `Violations: ${result.violations.filter((v: any) => v.severity === "error").length} errors, ${result.violations.filter((v: any) => v.severity === "warning").length} warnings\n` +
                        `Time: ${result.metrics.timeMs}ms`,
                        { padding: 1, borderColor: result.passed ? "green" : "red" }
                    ));

                    for (const violation of result.violations) {
                        const color = violation.severity === "error" ? chalk.red : chalk.yellow;
                        console.log(`  ${color("●")} [${violation.property}] ${violation.message}`);
                        if (violation.suggestion) {
                            console.log(`    ${chalk.gray("→")} ${violation.suggestion}`);
                        }
                    }
                }
            }

            if (allPassed) {
                spinner.succeed("All verifications passed");
            } else {
                spinner.fail("Verification failed");
                process.exit(1);
            }
        } catch (error) {
            spinner.fail("Verification error");
            printError(String(error));
            process.exit(1);
        }
    });

// ============================================================================
// LSP Command
// ============================================================================

program
    .command("lsp")
    .description("Start Language Server Protocol server")
    .action(async () => {
        // Import and start LSP server
        const { startServer } = await import("./lsp/server.js");
        await startServer();
    });

// ============================================================================
// REPL Command
// ============================================================================

program
    .command("repl")
    .description("Start interactive REPL")
    .action(async () => {
        printBanner();
        console.log(chalk.gray("Type ':help' for commands, ':quit' to exit\n"));

        const interpreter = new Interpreter({ mockLLM: true });
        const readline = await import("readline/promises");
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

        while (true) {
            try {
                const line = await rl.question(chalk.cyan("nexus> "));
                const trimmed = line.trim();

                if (!trimmed) continue;
                if (trimmed === ":quit" || trimmed === ":q") break;
                if (trimmed === ":help") {
                    console.log(`
Commands:
  :help          Show this help
  :quit, :q      Exit REPL
  :clear         Clear screen
  :env           Show environment
  <code>         Execute Nexus code
                    `);
                    continue;
                }
                if (trimmed === ":clear") {
                    console.clear();
                    printBanner();
                    continue;
                }
                if (trimmed === ":env") {
                    const ctx = interpreter.getContext();
                    console.log(`Workflows: ${Array.from(ctx.workflows.keys()).join(", ")}`);
                    console.log(`Agents: ${Array.from(ctx.agents.keys()).join(", ")}`);
                    console.log(`Tools: ${Array.from(ctx.tools.keys()).join(", ")}`);
                    continue;
                }

                // Try to parse and execute
                const { ast, errors } = parse(trimmed, "<repl>");
                if (errors.length > 0) {
                    for (const error of errors) {
                        printError(error.message);
                    }
                    continue;
                }

                if (ast) {
                    const result = await interpreter.interpret(ast);
                    console.log(chalk.gray("=> ") + JSON.stringify(result, null, 2));
                }
            } catch (error) {
                printError(String(error));
            }
        }

        rl.close();
        console.log(chalk.gray("\nGoodbye!"));
    });

// ============================================================================
// Init Command
// ============================================================================

program
    .command("init")
    .description("Create a new Nexus project")
    .argument("[name]", "Project name", "my-nexus-project")
    .option("-t, --template <template>", "Template: basic, support, review, finance, incident", "basic")
    .action(async (name: string, options: { template: string }) => {
        const spinner = ora(`Creating project ${name}...`).start();

        try {
            const projectDir = join(process.cwd(), name);
            mkdirSync(projectDir, { recursive: true });

            // Create directory structure
            const dirs = ["workflows", "agents", "tools", "tests", "docs"];
            for (const dir of dirs) {
                mkdirSync(join(projectDir, dir), { recursive: true });
            }

            // Create workflow file based on template
            let workflowContent = "";
            switch (options.template) {
                case "support":
                    workflowContent = readFileSync(join(__dirname, "..", "examples", "support-triage", "workflow.nexus"), "utf-8");
                    break;
                case "review":
                    workflowContent = readFileSync(join(__dirname, "..", "examples", "code-review", "workflow.nexus"), "utf-8");
                    break;
                case "finance":
                    workflowContent = readFileSync(join(__dirname, "..", "examples", "financial-report", "workflow.nexus"), "utf-8");
                    break;
                case "incident":
                    workflowContent = readFileSync(join(__dirname, "..", "examples", "incident-response", "workflow.nexus"), "utf-8");
                    break;
                default:
                    workflowContent = `workflow "${name}" version "1.0.0" {
    description: "A new Nexus workflow"
    author: "Your Name"
    tags: ["example"]

    agent MyAgent {
        model: "gpt-4o-mini"
        temperature: 0.1
        system: "You are a helpful assistant"
        tools: []
        requires: [input]
        ensures: [output]
    }

    pipeline {
        step process = MyAgent(input: input.value)
    }

    verify {
        terminates_within: 30s
        confidence_threshold: 0.8
        cost_budget: $0.10
    }
}`;
            }

            writeFileSync(join(projectDir, "workflows", "main.nexus"), workflowContent);

            // Create package.json
            const pkg = {
                name,
                version: "1.0.0",
                description: "Nexus DSL workflow project",
                scripts: {
                    "parse": `nexus parse workflows/main.nexus`,
                    "run": `nexus run workflows/main.nexus`,
                    "compile": `nexus compile workflows/main.nexus --target python -o dist`,
                    "verify": `nexus verify workflows/main.nexus`,
                },
                devDependencies: {
                    "nexus-dsl": "^1.0.0",
                },
            };
            writeFileSync(join(projectDir, "package.json"), JSON.stringify(pkg, null, 2));

            // Create README
            const readme = `# ${name}

Nexus DSL workflow project.

## Quick Start

\`\`\`bash
npm install
npm run parse    # Validate workflow
npm run verify   # Run verification
npm run compile  # Compile to Python
npm run run      # Execute workflow
\`\`\`

## Project Structure

- \`workflows/\` - Main workflow definitions
- \`agents/\` - Custom agent definitions
- \`tools/\` - Custom tool definitions
- \`tests/\` - Test files
- \`docs/\` - Documentation

## Learn More

- [Language Guide](https://nexus-dsl.dev/docs/language-guide)
- [Verification Guide](https://nexus-dsl.dev/docs/verification)
- [Examples](https://github.com/nexus-dsl/examples)
`;
            writeFileSync(join(projectDir, "README.md"), readme);

            // Create .gitignore
            const gitignore = `node_modules/
dist/
*.log
.env
.DS_Store
`;
            writeFileSync(join(projectDir, ".gitignore"), gitignore);

            spinner.succeed(`Project ${name} created`);
            printInfo(`cd ${name} && npm install`);
        } catch (error) {
            spinner.fail("Project creation failed");
            printError(String(error));
            process.exit(1);
        }
    });

// ============================================================================
// Examples Command
// ============================================================================

program
    .command("examples")
    .description("List available example workflows")
    .action(() => {
        const examplesDir = join(__dirname, "..", "examples");
        if (!existsSync(examplesDir)) {
            printWarning("Examples directory not found");
            return;
        }

        const examples = readdirSync(examplesDir, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => d.name);

        console.log(chalk.bold("\nAvailable Examples:\n"));
        for (const ex of examples) {
            const descFile = join(examplesDir, ex, "README.md");
            let desc = "";
            if (existsSync(descFile)) {
                const content = readFileSync(descFile, "utf-8");
                const firstLine = content.split("\n")[0];
                desc = firstLine ? firstLine.replace(/^#\s*/, "") : "";
            }
            console.log(`  ${chalk.cyan(ex.padEnd(20))} ${chalk.gray(desc)}`);
        }
        console.log("");
    });

// ============================================================================
// Main
// ============================================================================

program
    .name("nexus")
    .description("Nexus DSL - Declarative AI Workflow Language")
    .version(VERSION)
    .hook("preAction", () => printBanner())
    .parseAsync(process.argv).catch(error => {
        printError(String(error));
        process.exit(1);
    });