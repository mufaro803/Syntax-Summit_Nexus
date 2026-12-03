# Contributing to Nexus DSL

Thank you for your interest in contributing! This document outlines the process for contributing to the Nexus DSL project.

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+
- Git

### Development Setup

```bash
# Clone the repository
git clone https://github.com/your-org/nexus-dsl.git
cd nexus-dsl

# Install dependencies
npm install

# Build the project
npm run build

# Run tests
npm test

# Start development mode
npm run dev
```

## Project Structure

```
nexus-dsl/
├── src/
│   ├── ast/           # Abstract Syntax Tree definitions
│   ├── parser/        # Lexer & Parser (Chevrotain)
│   ├── interpreter/   # Runtime interpreter
│   ├── compiler/      # Multi-target compiler
│   ├── verifier/      # Formal verification engine
│   ├── lsp/           # Language Server Protocol
│   ├── stdlib/        # Standard library
│   ├── cli.ts         # Command-line interface
│   └── index.ts       # Public API
├── examples/          # Example workflows
├── docs/              # Documentation
├── tests/             # Test suite
└── video/             # Demo video assets
```

## Development Workflow

### Making Changes

1. Create a feature branch: `git checkout -b feature/your-feature`
2. Make your changes
3. Run tests: `npm test`
4. Run linter: `npm run lint`
5. Format code: `npm run format`
6. Commit with conventional commits: `git commit -m "feat: add new feature"`
7. Push and create PR

### Commit Message Format

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

Types:
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Formatting, missing semicolons, etc.
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `perf`: Performance improvement
- `test`: Adding missing tests
- `chore`: Maintenance

Examples:
```
feat(parser): add support for match expressions
fix(verifier): correct deadlock detection in parallel blocks
docs(language-guide): add lambda expression examples
```

## Code Style

### TypeScript

- Strict mode enabled
- No `any` types (use `unknown` or proper types)
- Explicit return types for public functions
- Use `const` by default, `let` when reassignment needed
- Prefer functional style over imperative

### Testing

- Write tests for new features
- Maintain >80% code coverage
- Use descriptive test names: `it("should parse agent with all fields", ...)`
- Test both success and error cases

### Parser Changes

When modifying the grammar:

1. Update lexer tokens in `src/parser/lexer.ts`
2. Update parser rules in `src/parser/parser.ts`
3. Add AST types in `src/ast/types.ts` if needed
4. Add tests in `tests/parser.test.ts`
5. Update documentation

### Verification Changes

When adding verification rules:

1. Add violation type in `src/verifier/engine.ts`
2. Implement check in appropriate `verify*` method
3. Add tests in `tests/verifier.test.ts`
4. Document in `docs/verification.md`

## Adding Examples

To add a new example workflow:

1. Create directory under `examples/your-example/`
2. Add `workflow.nexus` with the workflow
3. Add `README.md` with description
4. Add `input.json` with sample input
5. Add `expected-output.json` with expected result
6. Update `examples/README.md` (if exists)

## Documentation

- Update relevant `.md` files in `docs/`
- Keep language guide in sync with parser changes
- Add examples for new features
- Update CLI help text in `src/cli.ts`

## Pull Request Process

1. Ensure all tests pass
2. Ensure code is formatted (`npm run format`)
3. Ensure no lint errors (`npm run lint`)
4. Update documentation if needed
5. Add tests for new functionality
6. PR description should explain:
   - What changed
   - Why it changed
   - How to test it
   - Any breaking changes

## Release Process

1. Update version in `package.json`
2. Update `CHANGELOG.md`
3. Create release tag: `git tag v1.0.0`
4. Push tag: `git push origin v1.0.0`
5. GitHub Actions will build and publish

## Code of Conduct

- Be respectful and inclusive
- Welcome newcomers
- Focus on constructive feedback
- No harassment or discrimination

## Questions?

- Open a GitHub Discussion
- Join our Discord (link in README)
- Email: maintainers@nexus-dsl.dev

Thank you for contributing! 🎉