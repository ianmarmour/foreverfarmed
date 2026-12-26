# AGENTS.md

Rules for working in this project. "Always" and "never" rules are mandatory. "Prefer" and "avoid" rules are strong defaults: deviate only with a good reason.

- [Contributing](#contributing): committing, opening pull requests, writing READMEs, running CI, and releasing.
- [Code](#code): the TypeScript and React in this repository.
- [Design Documents](#design-documents): writing design documents, which live in `docs/design`.

## Contributing

### Authorship

- Always commit and open pull requests as the maintainer, never as an AI agent.
- Never mention an agent or AI tool anywhere: not in commit messages or trailers, branch names, pull requests, approvals, comments, code, or documentation.

### Commits and Branches

- Keep changes small and focused, with meaningful commit messages.
- Size each commit to a few hundred lines when possible, so a person can review it in one sitting.
- Don't add features or refactor unrelated code as part of a change.
- Always prefer merging to `main` over keeping separate long-lived feature branches.
- Name branches plainly after the change they carry, and delete them once merged.

### Pull Requests

- Keep pull requests under 2000 lines of code when possible.
- Keep descriptions short, with these parts in order:
  1. An introduction of about 1 paragraph.
  2. A bulleted list of changes, with no more than 10-20 items.
  3. A Testing section describing the testing done, if any, with basic proof such as test output.
- Always merge to `main` once CI/CD passes, if you have access. Don't wait for approval. Never merge while a check is failing or pending, because every merge deploys.

### README

Always start `README.md` with a header image and a row of badges, both centered, in place of a title heading:

```html
<p align="center">
  <img src="docs/images/header.png" alt="Mac Remote - For Apple TV" width="100%">
</p>

<p align="center">
  <a href="https://github.com/ianmarmour/<repo>/actions/workflows/ci.yml"><img src="https://github.com/ianmarmour/<repo>/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/ianmarmour/<repo>/actions/workflows/ci.yml"><img src="https://github.com/ianmarmour/<repo>/raw/badges/coverage.svg" alt="Test coverage"></a>
  <img src="https://img.shields.io/badge/Rust-1.97-b7410e?logo=rust" alt="Rust 1.97">
</p>
```

#### Header Image

- Save it as `docs/images/header.png`, 2172 pixels wide and under 2 MB.
- Look at the headers and logos of popular projects for the same platform first, and fit in with them. Don't copy another project's header.
- Keep it minimal: the project's name, a simple logo, or both on one flat color, without scenes, textures, or effects.
- Draw the logo as a flat shape in two or three colors that still reads at 40 pixels. Avoid generic app symbols.
- When the image uses artwork the project doesn't own, name the owner under Credits in the README, and say that the project's license doesn't cover it.
- Leave out anything that goes out of date, such as a version.
- Repeat the text of the image in `alt`.

#### Badges

Include these in order, and leave out any that don't apply:

1. **CI**: GitHub's own badge for the CI workflow on `main`.
2. **Test coverage**: always measured by CI, never typed in by hand. On `main`, draw it as an SVG and push it to a `badges` branch. Use a separate job for the push, and give only that job `contents: write`. This needs no outside service, so it also works in private repositories.
3. **Language version**: a static [Shields](https://shields.io) badge with the version the project targets. Update it in the same change as the version.
4. **Platform version**: the same kind of badge, for projects that run inside a host application, such as a game.

### CI

- Prefer simple action runners like GitHub Actions for unit tests and basic validation.
- Require lint, unit tests, and build to pass before merging. Run integration tests as a separate job before deploying.
- Build and test on multiple platforms only when the project is required to support them. In that case, use a matrix covering each required platform, and run platform-independent steps, such as lint, only once. Otherwise, use one runner for the project's platform, defaulting to Linux.
- Never skip, disable, or weaken a test or check to get a change merged.
- Avoid side effects and aim for hermetic builds whenever possible. Never call external APIs during regular CI builds. The only exception is installing dependencies pinned by a lockfile.
- Generate test reports so the output can be audited. Include test coverage where the language has a tool for it.
- Minimize CI/CD run time to keep compute costs low: cache dependencies, run jobs in parallel, set job timeouts, and cancel outdated runs.

### Secrets and Permissions

- Always read secrets from GitHub Secrets. Never commit them, and never expose them in logs or images.
- If a secret is ever committed, tell the maintainer immediately so it can be revoked. Deleting it from the code is not enough.
- Give workflow tokens read-only access by default, and add only the permissions a job needs.
- Prefer short-lived cloud credentials (OIDC) where supported, so there is no secret to store.
- Pin third-party actions to a full commit SHA.

### Deployment

- Deploy from `main` after each merge.
- Run a health check after each deploy, and roll back automatically if it fails.

### Releases

- Tag releases separately from deploys, using semantic versioning. Not every deploy is a release.
- Write release notes in the same style as pull requests: an introduction describing the release, then a list of changes and new features.

### Docker Images

- Prefer publishing images privately to GitHub Container Registry (`ghcr.io`). Use Docker Hub only for public projects that have opted into it.
- Tag images with the commit SHA, and with the version for releases. Never rely on `latest` alone.

## Code

### React Components

- Prefer reusing existing components over creating new ones when possible.
- Write function components. Name components in PascalCase (`UserCard`) and start hooks with `use` (`useTheme`). Components are the exception to the action verb rule for function names.
- Always type props with a dedicated interface named after the component (`UserCardProps`), declared in the same file. Never type props inline.
- Nest subcomponents inside their parent's directory (`component/subcomponent/subcomponent`) where it makes sense. Move a subcomponent up to the closest shared directory once more than one parent uses it.

```text
src/components/
  user-card/
    user-card.tsx
    user-card.test.tsx
    avatar/
      avatar.tsx
      badge/
        badge.tsx
```

### Effects

- Avoid `useEffect` wherever and whenever possible. Use it only to synchronize with an external system, such as a browser API or subscription, when nothing else fits.
- Handle user actions in event handlers.
- Reset a component's state by changing its `key`.

### Component Libraries

- Prefer a common component library over rebuilding components from scratch, for instance Mantine, Cloudscape, or Material UI (the core library, not MUI X, which has paid tiers).
- Use one component library per project. Check it for a suitable component before building a custom one.

### Routing and Tables

- Prefer TanStack Router for client-side routing when possible.
- Prefer TanStack Table for tables when possible. It is headless, so render it with the project's component library.

### Network Calls

- Always make the network calls of a page through TanStack Query, which caches what they return, shares it between components, and tries again when one fails. Never call `fetch` in a component or an effect.
- Define each query once with `queryOptions`, so that its key, its loader, and its type stay together. Everything that the result depends on goes in the key.
- Read queries with `useSuspenseQuery` in components, and with `client.query` everywhere else.
- Decide how long data stays fresh, how long it stays in the cache, and how often to try again in the query or in the defaults of the client, not where the data is used.
- Read what every row of a table needs once above the table, and share it with a provider. A subscription for each row makes long tables slow.

### State Management

- Prefer a composable set of context providers for shared state, with one provider per concern.
- Keep state local to a component until it needs to be shared.
- Keep the context private to its module. Export only the provider and a custom hook that throws when used outside the provider.
- Memoize the context value to prevent unnecessary consumer re-renders.
- Wrap only the part of the tree that needs the state, and compose providers by nesting them.

### Types

- Prefer interfaces.
- Prefer type unions when possible.
- Prefer string literal unions over raw string matching.
- Type all data whenever possible.
- Use zod for type-safe serialization and deserialization.
- Document all types using the TSDoc structure.
- Never use type escape hatches: `any`, `as` type assertions, non-null `!`, `@ts-ignore`, or `@ts-expect-error`. `as const` is fine.
- In extreme cases where a type can't be known, use `unknown` and narrow it.

### Functions

- Prefer `const` functions over raw `function` definitions.
- Start function names with an action verb and use camelCase: `fetchUserData`, `calculateTotal`.
- Prefer functions of 50 lines or less when possible.

### Code Style

- Readability first. Always value readability over cleverness or brevity.
- Avoid single-letter variable names. Prefer readable, descriptive names: `user` instead of `u`, `index` instead of `i`.
- Avoid classes.
- Prefer a single export statement over multiple export statements.
- Prefer immutable data structures using `const` over mutable ones when possible.
- Avoid code duplication whenever possible.
- Keep comments brief and focused on what needs pointing out. No long-winded narratives for AI to read.

### Iteration

- Prefer higher-order functions like `map`, `reduce`, and `filter` over complex looping structures like `for`.
- When a loop is needed, always prefer `for...of` because it handles async safely.

### Error Handling

- Always throw errors. Never swallow them: no empty `catch` blocks, and no catching an error only to log it and continue.

### Testing

- Place unit tests alongside the file they test in `src`: `example.ts` and `example.test.ts`, or `example.tsx` and `example.test.tsx`.
- Place integration tests in a `tst` directory next to `src`.
- Run integration tests only in CI or when a change specifically calls for them.

### Project Structure

- Prefer single-word file names where it makes sense: `user.ts`. When a name needs multiple words, use kebab-case: `user-profile.ts`.
- Prefer a file length limit of 300-500 lines whenever possible. Shorter files are fine; split longer ones by responsibility.
- Keep directories small and scoped to their module. Avoid large directories with 20+ files.
- Always gitignore the `dist` directory.
- Never directly edit built output (`dist`) or installed dependencies (`node_modules`).

### Dependencies

- Always install types along with a dependency if they're not included, for instance `@types` packages.
- Avoid all proprietary and freemium libraries, including the free tier of a library that also sells a paid version, for instance AG Grid or MUI X. Use fully open source libraries instead.
- Avoid dependencies that only provide a small amount of functionality. Something like left-pad can just be a small utility.

### Platform Compatibility

- Avoid platform-specific code. Make all libraries work across browser and native environments, preferably without polyfills whenever possible.

### Tooling

- Testing: prefer vitest.
- Compiling and type checking: always use `tsc`.
- Bundling applications: prefer vite, run after `tsc` as part of `build`.
- Linting: prefer oxlint.

### Build and Compiler

- Always use strict mode.
- Always compile to ESM.
- Always emit type declarations.

### package.json Metadata

- `author`: always `"Ian Armour"`.
- `homepage`: always the project's GitHub repository, for example `https://github.com/ianmarmour/<repo>#readme`.

### package.json Scripts

Always include these scripts:

- `build`: runs `tsc --noEmit` to strictly type check everything, including tests, then `tsc -p tsconfig.build.json` to emit to `dist` with test files excluded. Do not add a separate `typecheck` script.
- `lint`: runs the linter.
- `test`: runs only the unit tests in `src`, directly from the TypeScript source. It must never depend on `dist` or a prior build.
- `integ`: runs the integration tests in `tst`.
- `release`: runs `lint`, `test`, and `build`, and ensures the output artifacts are in the `dist` directory. It starts from a clean `dist` and fails if any test files end up in it. It does not run `integ`.

### README

Always include a `README.md` with the following structure:

1. Project Name, as a header image with badges below it
2. Introduction
3. Prerequisites
4. Installation Guide
5. Credits

## Design Documents

### Audience and Style

- Write for a senior or principal engineer. Skip basic explanations.
- Cut weasel words, such as "might", "fairly", "generally", and "should be able to". State what the system does, and put real uncertainty in Open Questions.
- Use concrete facts, not vague ones such as "recently", "soon", "many", or "fast". Give the date, number, or measurement: "launched on 2026-03-14", "p99 latency under 200 ms".
- Cut marketing terms, such as "seamless", "robust", "cutting-edge", and "world-class".
- Cut redundancy. State each fact once, in the section where it belongs, and refer to it from elsewhere.
- Prefer visualizations, schemas, and data models over complex narrative prose when possible. Use prose to explain the decisions they can't show.
- Make the document complete enough that the reader fully understands the system design and can implement the service from it.
- Be specific: name the technologies, interfaces, limits, and failure behavior.

### AI Writing Tics

Remove all of these before finishing the document:

- **Negative parallelism**: contrastive flips like "It's not X. It's Y." State Y directly.
- **Compulsive triplets**: clauses or nouns grouped in threes for rhythm, like "No X. No Y. Just Z." List as many items as there are.
- **Rhetorical Q&A pivots**: setup-and-snap lines like "The result?" or "What changed? The math did."
- **Trailing -ing padding**: a participial wrap-up on a finished thought, like "..., ensuring reliability" or "..., highlighting the need for scale."
- **Flat rhythm**: uniform sentence lengths and predictable transitions. Vary sentence length to suit the content.
- **Stock vocabulary**: words like "delve", "leverage", "crucial", "landscape", "tapestry", and "underscore". Use the plain word.
- **Inflated verbs**: "serves as", "stands as", or "boasts" where "is" or "has" works.
- **Signposting**: announcing content instead of giving it, like "It's worth noting that" or "Let's dive in".
- **Stacked transitions**: opening sentences with "Moreover", "Furthermore", or "Additionally".
- **Summary closers**: ending a section by restating it, like "In conclusion" or "Overall".
- **Inflated significance**: claims like "a pivotal shift" or "a testament to".
- **Vague attribution**: "experts say" or "studies show" without a citation.
- **Synonym cycling**: renaming the same thing for variety. Use one term per concept throughout.
- **Formatting tics**: overused em dashes, bold on ordinary phrases, and emoji.

### Length

- Aim for about 2 pages (roughly 1,000 words) and stay under 3 when possible. The appendix doesn't count.
- Move long supporting detail, such as full schemas, complete API contracts, and extra mockups, to the appendix and link to it. Keep the key decisions in the main document.

### Accuracy and Citations

- Never invent facts, numbers, or requirements. Put anything unknown in Open Questions.
- Cite all data and claims that need a source. Mark each inline with a number that links to its entry in the appendix, such as `[[1]](#citations)`.

### Format

- Write the document in Markdown.
- Include every section below, in this order, using the heading levels shown.
- If a section doesn't apply, keep the heading and say why in one sentence. The exception is Definitions: leave it out when no terms need defining.

```text
# <Title>
## Introduction
## Definitions
## Requirements
## In Scope
## Out of Scope
## Design
### Overview
### Frontend
#### <Component>
### Backend
#### <Component>
#### Data Model
### Alternatives Considered
## Security
## Testing
## Metrics and Alarming
## Open Questions
## Appendix
### Citations
```

### Introduction

- Write a single paragraph of background covering why we're doing this and what we're doing.

### Definitions

- Write a bulleted list of the acronyms and jargon used in the document, with each term in bold followed by a single-sentence explanation: `- **Term**: explanation.`
- Include only terms that aren't industry standard and that the reader would not understand. Skip terms like API or SQL.

### Requirements

- Write a bulleted list of requirements, each with an ID (`R1`, `R2`) so other sections can refer to it.
- Make each requirement testable. Cover both functional requirements and non-functional ones, such as latency, scale, and cost.

### In Scope

- Write a bulleted list of what this design covers.

### Out of Scope

- Write a bulleted list of what this design does not cover.

### Design

#### Overview

- Describe the architecture in 1-3 paragraphs.
- Include a Mermaid diagram of the architecture.

#### Frontend

- Start with an introduction to the frontend.
- Add a section for each frontend component, covering its design with renders or mockups.
- Always make mockups rendered 2D or 3D images, embedded in the document. Never use ASCII art.

#### Backend

- Start with an introduction to the backend.
- Add a section for each backend component, covering its design with interfaces and API contracts written out and described.
- Include a Data Model section covering schemas, storage choices, and how the data is accessed.

#### Alternatives Considered

- List the other realistic options and why each was not chosen.

### Security

- Describe the security posture, policies, and risks.

### Testing

- Describe how the design will be tested, including unit, integration, and load testing where relevant.
- Show how each requirement will be verified, by ID.

### Metrics and Alarming

- List the metrics that track whether the design is successful, with a target for each.
- List the metrics that track risks, with the alarm threshold and the expected response for each.

### Open Questions

- List the open questions this design document does not solve.

### Appendix

- Include all supporting links and data, with subsections where relevant.
- Include a Citations subsection: a numbered list with a link to the source of every citation in the document.
