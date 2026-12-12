# LogCat Studio Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Deliver a runnable, packaged Windows desktop HTTP log viewer with ADB capture and fixture demo mode.

**Architecture:** A Node worker owns subprocesses, parsing, bounded transactions and queries. Main validates IPC and owns the window; a sandboxed preload exposes named operations. React renders summaries and one selected detail.

**Tech Stack:** Electron, TypeScript, React, electron-vite, Zustand, TanStack Virtual, Zod, Vitest, Playwright, electron-builder.

**Spec:** ../specs/2026-12-03-http-log-viewer-design.md

## Global Constraints

- Passive log capture; one retained session; no device log clearing or ADB-server termination.
- 5,000 transactions, 64 MiB payload, 256 KiB/body, 32 KiB metadata/transaction, 8 KiB URL, 256 active sections.
- No silent FIFO matching of ambiguous requests; preserve unknown/omitted/truncated body states.
- Sandbox renderer, narrow validated IPC, no remote assets, no payload persistence.
- Windows x64 initial delivery; distinguish real-device validation from fixtures.

## Review Focus

- Same URL on concurrent threads must remain ambiguous (parser tests).
- Clear/start during asynchronous work must not restore stale rows (protocol and smoke tests).
- Non-ASCII text split across chunks must survive (decoder tests).
- Oversized logs and histories must remain bounded (store/performance tests).
- Missing ADB and child exits must leave actionable UI states without orphan clients (lifecycle tests).

## Task 1: Typed capture engine

Files: package.json, tsconfig.json, vitest.config.ts, src/shared/{model,contracts,limits}.ts, src/capture/{engine,store,framer,filters}.ts, tests/engine.test.ts.

Interfaces: CaptureEngine.feed(chunk: Buffer), finish(reason: string), clear(), tick(now: number); TransactionStore.list(filters: Filters), get(id: string); summary rows exclude bodies.

- [ ] Establish TypeScript/test tooling and shared contracts.
- [ ] Write tests for noise rejection, OkHttp/Ktor multiline bodies, duplicate headers, same-URL ambiguity, failure-only events, UTF-8 splitting, truncation and count limits.
- [ ] Run tests; verify missing engine behavior fails.
- [ ] Implement framing, stateful format handling, conservative matching and bounded storage.
- [ ] Run `npm test`; all engine cases pass.

## Task 2: ADB, worker and secure desktop bridge

Files: src/capture/{adb,worker,publisher}.ts, src/main/{index,settings}.ts, src/preload/index.ts, tests/adb.test.ts, tests/publisher.test.ts, electron.vite.config.ts.

Interfaces: worker commands are validated Command union; worker returns Result or Event with generation. Preload exposes Api from shared/contracts.ts. listDevices returns Device[]; start receives serial/PID/tags; detail returns one transaction.

- [ ] Test command argument validation, device parsing, bounded subprocess output and publisher acknowledgement/resync.
- [ ] Run new tests and observe failures.
- [ ] Implement bounded ADB discovery and owned child lifecycle, worker commands, summary publication and detail queries.
- [ ] Implement app protocol, sandboxed BrowserWindow, sender validation and settings picker.
- [ ] Run `npm test` and `npm run typecheck`; all pass.

## Task 3: React inspection workspace

Files: src/renderer/src/{App,store,Inspector,RequestList}.tsx/ts, styles.css, index.html, src/capture/demo.ts, tests/ui.test.tsx.

Interfaces: React consumes Api only; store holds summaries, selection, status, filter settings; inspector loads details by ID and generation.

- [ ] Write tests for unknown bodies, safe plain-text rendering and invalid JSON fallback.
- [ ] Observe failures, then implement inspector and dense accessible virtualized workspace.
- [ ] Include device settings, filters, follow-latest, keyboard actions, disconnected/empty/demo states, copy controls.
- [ ] Run `npm test`, typecheck and build.

## Task 4: Delivery and review

Files: tests/smoke.mjs, scripts/benchmark.ts, electron-builder.yml, README.md, docs/{architecture,android-logging-setup,compatibility}.md.

- [ ] Run Electron smoke against built app; exercise demo, filtering, inspection, clear, narrow window, unavailable ADB and screenshot.
- [ ] Fix observed issues with regression coverage.
- [ ] Run bounded replay benchmark and package Windows app.
- [ ] Have fresh reviewer inspect correctness/security/resource/lifecycle behavior, address material findings and run full checks.
- [ ] Record exact validation results and deliver executable and startup instructions.

## Execution decisions

The user approved the design and explicitly requested the final product; proceed through implementation without another approval gate. The workspace is a new non-Git project, so no branch/worktree/commit workflow applies. Maintain progress in docs/superpowers/progress.md instead of Git-dependent shell scripts.
