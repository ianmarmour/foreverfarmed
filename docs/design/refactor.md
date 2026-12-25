# Refactor to the Project Rules

## Introduction

Forever Farmed ranks what to farm in WoW Forever by gold per hour. It is 10,666 lines of TypeScript in 39 files with no tests [[1]](#citations). The page is one 2,266-line script that writes HTML strings, and the data pipeline passes numbered tuples between steps, so a change to one calculation is checked by hand in a browser. This design moves the code to the rules in [`AGENTS.md`](../../AGENTS.md): a React page, typed and validated data, small modules, and automated tests. The numbers the site shows and the way it looks stay the same.

## Definitions

- **Pipeline**: the Node scripts that download game and auction data and write the JSON files in `public/data`.
- **House**: one auction house, identified by region, ruleset, and faction, such as `eu-110`.
- **Pull**: the mobs that attack together at one spawn point.
- **Loop**: a closed gathering route through one zone.
- **Golden files**: the outputs of the code before the refactor, kept to compare against.

## Requirements

- **R1**: For the same inputs, every file in `public/data` is byte-identical before and after, except timestamps.
- **R2**: Every view shows the same text at 1440 px and 390 px, and differs in at most 0.1% of pixels.
- **R3**: Existing links and saved settings keep working, including `?beta=1`, `#<house>`, and the `loot-ledger` key in local storage.
- **R4**: Herbing, Mining, and Dungeons stay visible only to beta browsers.
- **R5**: The source contains no `any`, `as` assertion, non-null `!`, `@ts-ignore`, `@ts-expect-error`, class, or empty `catch`.
- **R6**: No source file exceeds 500 lines. No function exceeds 50 lines, except those listed with a reason in the lint configuration.
- **R7**: The first rows appear within 4.1 s on desktop and 2.9 s on a phone at 4x CPU throttling, 10% over today's 3.7 s and 2.6 s [[2]](#citations).
- **R8**: The page downloads at most 250 KB of compressed JavaScript before the first rows. It downloads 46 KB today [[1]](#citations).
- **R9**: A deploy that fails its health check is rolled back without a person acting.
- **R10**: The hourly refresh takes no longer than today's median of 202 s [[3]](#citations).

## In Scope

- The page, the pipeline, their shared types, unit and integration tests, CI, and `README.md`.

## Out of Scope

- New features, changes to a calculation, and visual changes.
- The layout of `public/data` and of the `cache` and `state` branches, which hold hours of computed routes.
- The auction and loot sources.

## Design

### Overview

The code splits into four modules with one direction of dependency. `schema` describes every data file. `domain` holds the calculations as pure functions. The pipeline and the page both import those two and never each other. A calculation that exists today in both the page and the pipeline, such as the pace of a kill, has one implementation in `domain`.

```mermaid
flowchart LR
  sources["Game, auction, and loot sources"] --> pipeline["src/pipeline"]
  pipeline --> data[("public/data JSON")]
  data --> web["src/web"]
  schema["src/schema"] --> domain["src/domain"]
  schema --> pipeline
  schema --> web
  domain --> pipeline
  domain --> web
  web --> site["dist/site"]
  data --> site
  site --> worker["Cloudflare Worker"]
```

### Frontend

The page becomes a React 19 application bundled by Vite. Mantine is the component library, TanStack Router owns the URLs, and TanStack Table owns sorting and paging. All four are MIT licensed [[4]](#citations). The current style sheet moves to CSS modules beside each component. Mantine runs without its own styles, so that the page keeps today's look, and gives the popups, the drawer, and their keyboard and focus handling. The renders below are today's pages and are the target.

#### Board

One `Board` component renders the ranked table for all four tabs from a column definition per tab. It replaces three separate table renderers.

![Grinding tab with filters and the ranked table](images/grinding.webp)

#### Detail Panel

A Mantine `Drawer` holds the panel for a mob, item, route, or dungeon. The router decides which one is open, so back and forward work without custom history code. `LootTable`, `PriceChart`, and `SpawnMap` are shared between panels.

![Mob panel for Stone Guardian](images/mob.webp)

#### Route Maps

The herb, ore, and dungeon maps draw on a canvas at display rate. Each stays a plain module with `mount`, `update`, and `destroy`, wrapped by one component that calls them from an effect. This is the only use of `useEffect`.

![Herbing route in Felwood](images/herb-route.webp)

![Dungeon route in Dire Maul East](images/dungeon.webp)

#### State

| Provider | Holds | Source |
|---|---|---|
| `SettingsProvider` | DPS, health, filters, layer swaps | local storage, validated on read |
| `LanguageProvider` | language and translated names | `names/<language>.json` |
| `MarketProvider` | the selected house's prices | `h/<house>.json` |
| `FarmsProvider` | what an hour of farming each mob earns | the market, the settings, `mobs.json`, `fights.json` |

Files load once through Suspense and are cached by path, so files that never change with a setting need no provider. A provider holds the promise of its data and defers changes, so the old rows stay until the new ones are ready. A failed download or a file that doesn't match its schema throws to an error boundary, which names the file and offers a reload.

### Backend

The pipeline stays a set of Node scripts that run in GitHub Actions, with no server.

#### Steps

Each step exports one `PipelineStep`. A runner replaces the 12 chained npm scripts: `npm run pipeline` runs all steps in order and `npm run pipeline -- nodes routes` runs two.

```ts
/** One stage of the data refresh. */
interface PipelineStep {
  /** The name used on the command line, such as `nodes`. */
  readonly name: StepName;
  /** Does the work, and throws if an input is missing or invalid. */
  readonly run: (context: PipelineContext) => Promise<void>;
}
```

#### Route Cache

A finished loop is reused while its key matches. The key hashes the source text of `routes.ts` today, so renaming a variable recalculates 88 zones, which took 6 min 28 s on four cores on 2026-12-24. The key becomes an explicit `ROUTE_VERSION` constant plus the hash of the inputs. The new keys are written into the `cache` branch in the same push as the change, which avoids a recalculation in CI.

#### CI and Deployment

| Workflow | Trigger | Jobs |
|---|---|---|
| `ci.yml` | pull request, push to `main` | `check` (lint, unit tests with coverage, build), `integ` |
| `site.yml` | after `ci.yml` passes on `main`, hourly | refresh, deploy, health check, rollback |

`ci.yml` calls no external API. Lint, tests, and build share one job because GitHub bills each job in a private repository by the started minute [[5]](#citations). Actions are pinned to commit SHAs and tokens are read-only, except in the refresh job, which writes the `cache` and `state` branches. The health check requests `index.html` and `data/meta.json` and compares the build ID. On failure, the previous version is redeployed with `cf workers deployments create` [[6]](#citations).

#### Data Model

The JSON files keep their compact tuples: `mobs.json` is 1.1 MB compressed for 5,484 mobs, and named keys would add to every download. A zod schema per file decodes a tuple into an object with named fields, and the pipeline encodes with the same schema. Code outside `src/schema` never indexes a tuple.

```ts
/** A mob and what is known about farming it. */
interface Mob {
  readonly id: number;
  readonly name: string;
  readonly levels: LevelRange;
  readonly rank: MobRank;
  readonly place: string;
  readonly placeKind: PlaceKind;
  readonly spawnCount: number;
  readonly respawnSeconds: number | null;
  readonly health: number | null;
  readonly damagePerSecond: number;
}
```

### Alternatives Considered

- **Split the current page without React**: the least work, and it leaves the hand-written HTML strings and event wiring that make changes risky.
- **Material UI or Cloudscape**: both impose a visual language that is further from the current design than Mantine's unstyled layer.
- **Rewrite in one pull request**: about 10,000 lines at once, five times the review limit in `AGENTS.md`.
- **Named keys in the JSON files**: simpler to read, and it breaks R1 and invalidates the caches.

## Security

The site is static, takes no user accounts, and stores only display settings in the browser. React escapes text that today passes through a hand-called `esc` function, which removes the injection risk of a missed call. Secrets stay in GitHub Secrets and are available only to `site.yml`. Downloaded files are parsed as data and never executed.

## Testing

| Requirement | Verification |
|---|---|
| R1 | Run every step on a frozen copy of its inputs before and after each pull request and compare SHA-256 hashes. |
| R2 | Playwright compares text and screenshots of 40 views with the golden files. |
| R3, R4 | Playwright opens old links, saved settings, and beta states. |
| R5, R6 | oxlint rules fail the build. |
| R7, R8 | Playwright measures load time and transfer size against the budget. |
| R9 | Deploy a build with a broken `meta.json` to a preview Worker and confirm that the previous version returns. |
| R10 | Compare the run time of ten hourly runs before and after. |

Unit tests cover `domain` and `schema`, including the pull, pace, and loop calculations. No load test is needed because Cloudflare serves static files.

## Metrics and Alarming

| Metric | Target | Alarm and response |
|---|---|---|
| Lines of source covered by unit tests | 80% of `domain` and `schema` | Below 80% fails `ci.yml`. |
| Failed hourly refreshes | 0 a day | GitHub emails the maintainer. The site keeps its last data. |
| Health check failures after a deploy | 0 | Automatic rollback, then a failed run. |
| Compressed JavaScript before the first rows | 250 KB | Above 250 KB fails `integ`. |

## Open Questions

None are left. The answers to the ones from the start:

- The Cloudflare API token in use may redeploy an earlier version. In a rehearsal on a Worker of its own on 2026-12-25, a build with a `meta.json` without auction houses failed the health check, and the version before was live again.
- The wordmark is part of the HTML and shows before the script has started, after 0.2 s at 4x CPU throttling, as on the page before.

## Appendix

### Order of Work

Each row is one or more pull requests under 2,000 lines, and each is live before the next starts.

1. Tooling: vitest, oxlint, the build, `ci.yml`, and the golden files.
2. `src/schema` and `src/domain` with unit tests.
3. Pipeline steps, smallest first, and the route cache key.
4. React providers, `Board`, and the panels, built beside the current page.
5. Route maps.
6. Switch the site to the React page and remove the old one.
7. Deployment health check, rollback, `README.md`, and badges.

### Code Measurements

Measured on commit `e4a46f12` with the TypeScript compiler API [[1]](#citations).

| Measure | Count |
|---|---|
| Files over 500 lines | 3 |
| Functions over 50 lines | 24 |
| `as` assertions | 99 |
| Non-null `!` | 1,016 |
| One-letter names | 3,037 |
| Indexed `for` loops | 237 |
| Empty `catch` blocks | 9 |
| Classes | 7 |

### Phone Layout

![Grinding tab at 390 px](images/grinding-phone.webp)

### Citations

1. Source and built files at commit [`e4a46f12`](https://github.com/ianmarmour/foreverfarmed/tree/e4a46f12aab789bb907a4d5e6395a8de95ee59c0).
2. Median of four Chromium loads of [foreverfarmed.com](https://foreverfarmed.com) on 2026-12-24 at 4x CPU throttling, until the first table row.
3. Last 11 runs on `main` on 2026-12-24, 146 s to 306 s: [Actions](https://github.com/ianmarmour/foreverfarmed/actions/workflows/site.yml).
4. Licenses: [React](https://github.com/facebook/react/blob/main/LICENSE), [Mantine](https://github.com/mantinedev/mantine/blob/master/LICENSE), [TanStack Router](https://github.com/TanStack/router/blob/main/LICENSE), [TanStack Table](https://github.com/TanStack/table/blob/main/LICENSE), [Vite](https://github.com/vitejs/vite/blob/main/LICENSE).
5. [GitHub Actions runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing), "Points to note about rates for runners".
6. [Cloudflare Workers rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).
