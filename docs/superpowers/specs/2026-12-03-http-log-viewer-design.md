# LogCat Studio: Android HTTP Log Viewer

Date: 2026-12-03
Status: Approved by user; implemented. See ../../validation.md for delivered behavior, verification evidence and deviations from this initial design.

## 1. Intent and agreed direction

Build a local desktop HTTP log viewer with Electron, TypeScript, and React. Its users are Android developers who need to inspect requests without searching through Android Studio Logcat noise. Reconstruct existing OkHttp/Retrofit and Ktor logging output into readable transactions; support USB devices and emulators already visible to ADB.

The user requested analysis, planning, architecture, UI design, and implementation in that order. They confirmed familiarity with HTTP, React/TypeScript, and Electron process boundaries. After the recommendation of a passive viewer first, they said to continue. This design takes the recommended passive approach. The following defaults are architect decisions proposed for approval, not separate requirements asserted on the user's behalf.

Working product name: LogCat Studio. Initial delivery and packaging validation target Windows x64, matching the development environment. Keep source and process invocation portable; macOS/Linux installers and signing are later validation work. No promised RAM figure before measurement.

## 2. Approaches

1. Passive ADB log viewer (selected direction): no custom Android integration required beyond enabling suitable logging. Supports existing text formats but cannot guarantee pairing when identifiers are absent or recover missing content.
2. Passive viewer plus optional structured Android events: adds request IDs, sequence numbers, and explicit body boundaries. Better correlation, but introduces Android integration libraries and a versioned protocol. Leave extension points; do not build this integration in the MVP.
3. Proxy capture: not selected because it changes the requested capture mechanism and requires traffic routing and potentially certificate setup. It cannot simply replace the requested ADB workflow.

## 3. Scope

### MVP

- Discover ADB from a configured executable path, Android SDK environment locations, then PATH; verify with a bounded version command. Settings provide a native executable picker. Never download or bundle ADB automatically.
- List devices and emulators, including unauthorized/offline states. Select one ready serial explicitly; no accidental default-device routing.
- Capture from one device at a time; optional numeric PID and exact tag restrictions, with all-device-process capture as the explicit default. Discovery and the device picker stay available outside capture.
- Start, stop, clear, follow latest, search, filter, and inspect requests. Stopping capture preserves history; clearing starts a new capture generation and clears parsing state.
- Recognize common OkHttp BASIC/HEADERS/BODY forms, failures, omitted body markers, and default Ktor INFO/HEADERS/BODY/ALL forms. Support Ktor's OkHttp-shaped output through the same format adapter without claiming certain library attribution.
- Reassemble multiline text conservatively; expose partial, ambiguous, omitted, and truncated content.
- Display method, full captured URL, timestamp, request/response headers, request/response bodies, HTTP status, and available timing. Unknown values remain unknown.
- Expand/collapse one transaction inspector at a time; collapsible header and body sections; raw/pretty JSON views; copy selected URL, headers, or body.
- Search captured full URL, method, and HTTP status; method multi-select, status class/exact code, format, and capture-quality filters. Case-insensitive literal search; no user regex in MVP.
- Dark interface, virtualized request list, bounded capture storage, lifecycle diagnostics, and a clearly labeled demo capture using fixtures.
- Unit/integration tests, packaged Windows smoke test, README, Android logging setup guide, format compatibility notes, and an architecture article with examples linked to actual code.

### Later

Package-name picker and PID tracking across app restarts; automatic reconnect with clear capture-gap semantics; persistent sessions; JSON/HAR import/export; body search; cURL generation; diffing; multiple simultaneous devices; wireless pairing UI; light theme; structured Android logger; signed multi-platform installers and updates.

### Non-goals and anti-goals

Do not proxy traffic, install certificates, replay requests, modify Android apps, clear the device's log buffers, or retain every raw logcat line. No database, telemetry, cloud service, embedded code editor, automatic payload interpretation as HTML, or fetching URLs found in logs. Avoid silently guessed request matches, empty-body representations for missing data, and unbounded arrays/queues.

## 4. Input and compatibility contract

ADB must be installed and the device must have debugging authorized. App-side logging must already emit the requested fields. Retrofit itself is not a distinct log grammar: commonly it uses OkHttp's interceptor. User-configurable loggers can alter tags, prefixes, chunking, and entire formats; arbitrary custom formats are outside guaranteed support.

Use explicit logcat text formatting with timestamps, PID, TID, priority and tag. Probe supported formatting options before capture: prefer threadtime with year/UTC modifiers; fall back to plain threadtime while preserving raw device timestamp and recording timezone/year as unknown. A host receipt timestamp is a separate value. ADB read chunks are not log records. Preserve blank body lines and indentation.

Support tested metadata-prefixed records and physical continuation lines belonging to the preceding record. Preserve original text alongside any normalized content; strip only configured, recognized logger prefixes such as `HttpClient:`, never arbitrary colon-delimited content. A prefix-looking body line is inherently ambiguous in text output; flag suspected framing ambiguity and document that binary logcat framing is a possible future adapter.

Start with existing recent backlog allowed, because it may contain the start of a request whose response arrives after capture begins. Do not use `logcat -c`. Clearly label capture start and device-log timestamps; never present retained historical records as newly issued requests. Limit initial backlog using supported logcat tail options, with a documented bounded count (default 1,000 records); fail with an actionable message if the selected command options are unsupported rather than silently dumping all history.

Use parser fixtures for pinned representative OkHttp 4.x/5.x and Ktor 2.x/3.x formats. Claim compatibility only for fixture families actually tested, not all versions. Custom tags are allowed; library detection comes from structural grammar. Standard-looking text can be emitted by any app, so provenance is inferred unless explicitly supplied.

## 5. Architecture

```mermaid
flowchart LR
    A[Android logcat] --> B[ADB child process]
    subgraph Worker[Node worker: capture engine]
      B --> C[UTF-8 decode and record framing]
      C --> D[Source and format routing]
      D --> E[Stateful parsers and correlation]
      E --> F[Bounded transaction store]
      F --> G[Summary batches and detail queries]
    end
    G <--> M[Electron main: validated IPC and lifecycle]
    M <--> P[Sandboxed preload: narrow typed API]
    P <--> R[React: virtual list and selected inspector]
```

### Main process

Own the application window, native file picker, settings file, IPC authorization, worker lifecycle, and graceful shutdown. Validate every renderer command at runtime and validate its sending frame against the trusted application origin. Only the main process can set an executable path through the settings workflow. No arbitrary command execution API.

### Capture worker

Own device commands, the ADB subprocess, framing, parsers, correlation, bounded storage, filtering, and summary publication. This avoids forwarding raw logcat noise between processes and prevents CPU-heavy parsing from blocking window events. The worker is a responsiveness boundary, not a security sandbox. TypeScript modules for framing and parsing are pure and can run under tests without Electron or a real device.

### Preload

Expose named methods via contextBridge: listDevices, getSettings, chooseAdbExecutable, startCapture, stopCapture, clearCapture, setFilters, getTransaction, acknowledgeBatch, and subscribe. Subscription returns an unsubscribe function. Expose no ipcRenderer, generic send/invoke, filesystem primitives, or shell methods. Bundle preload as a sandbox-compatible CommonJS artifact.

### Renderer

Render summaries and one selected transaction. Zustand holds connection/capture state, filters, ordered summaries, selected ID, and inspector state. Use selectors and stable IDs so an unrelated request update does not rerender every row. Keep React state out of the parser. Body text lives authoritatively in the worker and is retrieved for the selected transaction only.

## 6. ADB lifecycle

Use Node child_process spawn/execFile with explicit argument arrays, `shell: false`, and `windowsHide: true`. Standard adb.exe is required on Windows; do not execute arbitrary batch wrappers. Resolve configured paths with filesystem APIs, not shell interpolation. Validate a serial against freshly discovered devices and PID as a positive integer; tags are data for parser filtering, not shell fragments.

Short-lived discovery/version commands have a 5-second timeout and 256 KiB output limit. Refresh devices on demand and every 3 seconds while the chooser is open; do not start overlapping refresh commands. Parse device output by state, retaining useful model names. Show an actionable unauthorized-device instruction and distinguish missing executable, offline device, command rejection, and unexpected termination.

Capture command shape: `adb -s <serial> logcat -v <probed-format> -T 1000`, optionally `--pid=<pid>` only if supported. Read stdout as data; stderr is bounded operational diagnostics, never HTTP content. Do not suppress arbitrary tags at the transport level by default, since users can customize loggers.

Lifecycle states: idle, starting, capturing, stopping, error. Commands serialize. Start validates parameters, records a new session ID, and waits for successful process spawn; process spawn means capture started, not that HTTP logs exist. Stop closes only the owned logcat client, drains framed buffered output with a bounded deadline, finalizes open records as incomplete, and releases listeners/timers. Never kill the shared ADB server.

Unexpected disconnect or exit ends the session, preserves existing history, and marks open transactions interrupted. Reconnect is manual in MVP. A PID filter is explicitly tied to that process instance; changing it requires a new session. App close/window close stops the worker's owned child before terminating the worker, with a bounded termination fallback if the worker is unresponsive. Track the owned child PID in main for fallback cleanup; never kill by process name.

Only one session is retained in the MVP. Stopped history stays readable until Clear, app exit, or a successful new capture start. Selecting a different device or PID alone does not clear history. When history exists, label the action `Start new capture` and show `Replaces current history`. Validate and successfully spawn the new client before atomically replacing history; if startup fails before that boundary, keep old history. The new session can contain overlapping device backlog, but it is not merged with the old session, avoiding false deduplication and mixed-device rows.

Clear capture resets store, pending correlation, framing state, counters, and generation under a worker command barrier while capture can continue. Discard a partially accumulated physical line at the boundary. New records can form response-only rows; data before clear must not reappear through stale batches. Pending inspector queries carry generation IDs.

## 7. Parsing and correlation

### Pipeline

1. Incrementally decode UTF-8 so a multibyte character split across chunks survives.
2. Frame physical lines with a byte limit; after an oversized line, drop until its newline and count the loss.
3. Parse logcat metadata; distinguish buffer banners, continuations, and malformed records.
4. Apply optional PID/tag restrictions. Keep only short-lived metadata for irrelevant records; do not retain noise.
5. Detect anchored HTTP start/status markers. Accept continuation content only in an active recognized source/section.
6. Feed a stateful format adapter; emit request/response fragments, failures, body omissions, and section ends.
7. Correlate fragments conservatively; update normalized transactions with a monotonically increasing revision.
8. Enforce all bounds and publish coalesced summary changes.

### Format states

OkHttp: request start -> request headers -> optional request body -> request end; response start -> response headers -> optional response body -> response end. Failures are independent terminal events. BASIC may have no section-end marker; emit request/response metadata immediately and keep capture completeness unknown until another boundary/timeout, without claiming the HTTP call timed out. An observed end marker can close HEADERS logging, but cannot prove an absent body was empty. Explicit omitted-body markers are retained with their reason. Parse status independently of optional reason phrases and preserve distinct header-time and body-end timing fields.

Ktor default: REQUEST and METHOD establish request metadata; COMMON HEADERS and CONTENT HEADERS select header parsing; BODY START/BODY END bracket body content; RESPONSE and FROM establish response metadata. Header arrow markers are interpreted only in header state. Request and response blocks may arrive from different threads. A body end closes a section, not necessarily a matched transaction. Header-only blocks finish at a known next block boundary or become quiescent/unknown after the idle timeout. Support exception forms represented in pinned fixtures. Ktor OkHttp-shaped logs use the OkHttp adapter with origin `unknown` unless configured.

Once inside a body, ordinary header-like lines are body text. Exact format delimiters remain reserved; if a payload itself imitates a delimiter, the text stream may be undecidable. Preserve diagnostics and expose ambiguity instead of claiming universal lossless parsing. Never use balanced braces as the sole body boundary: valid bodies can be arrays, scalars, plain text, or incomplete JSON.

Transport chunks are reassembled without inserting characters; known physical body lines are joined with their captured line separators. Arbitrary logger chunking across log records can hide whether the original boundary was a newline. Without a supported logger-specific convention, preserve the observed line break, show raw text if JSON parsing fails, and report uncertain reconstruction. Do not remove line breaks until JSON happens to parse or silently repair JSON. Noise from a different source is rejected; unrelated text emitted inside an active HTTP block by the exact same source cannot always be distinguished from body text. Document this limitation and expose provenance.

### Matching policy

Source identity includes session/generation, device, PID, tag and available TID. Never match across generations or sessions. Track active sections by source and format; an overlapping new block that cannot be assigned safely closes the prior section as ambiguous/incomplete rather than continuing to append into it.

Native supported text logs do not guarantee globally unique request IDs. Do not manufacture one from URL, thread or timestamps. Within a session, first collect pending candidates compatible with PID, format, tag, and exact captured URL. Pair only if that candidate set has exactly one member. TID and block order enrich the explanation but do not break ties between multiple compatible pending requests in the MVP. When thread differs but one compatible candidate exists (common with asynchronous logging), allow a labeled heuristic match. Every inferred pairing retains a reason; even a unique candidate is not labeled certain, because missing logs can hide competing calls. This deliberately conservative policy sacrifices some potentially valid pairings to avoid silently mixing simultaneous calls to the same URL.

If multiple candidates remain, preserve the response as an unmatched response transaction with candidate IDs (bounded to 20) and mark affected requests ambiguous. Do not pair by FIFO. Missing URL in failures permits matching only to one clearly active source transaction; otherwise keep a failure-only row. Redirected URLs that do not match remain unpaired, unless actual explicit evidence in a supported fixture links them. Never deduplicate equal URLs or equal bodies: retries are distinct events.

### Timeouts and discontinuities

Use host monotonic elapsed time for parser expiration; device wall-clock time is for display, not scheduling. Idle body sections expire after 30 seconds; pending correlations expire after 120 seconds. Expiration says capture incomplete/response not observed, not HTTP failure. A stale response can still produce a response-only row.

On known data loss, reset affected framing/section/correlation state and mark in-flight transactions interrupted. Unknown original truncation cannot always be detected; distinguish detected loss from uncertain completeness. Continue scanning for recognizable starts after malformed input.

## 8. Data model

```ts
type Header = { name: string; value: string }; // Preserve duplicates and order.
type BodyState = 'unknown' | 'empty' | 'captured' | 'omitted' | 'truncated';

interface CapturedBody {
  state: BodyState;
  raw: string;
  capturedBytes: number;
  declaredBytes?: number;
  omissionReason?: string;
  contentType?: string;
  completeness: 'complete' | 'partial' | 'unknown';
}

interface HttpMessage {
  headers: Header[];
  headersCompleteness: 'complete' | 'partial' | 'unknown';
  body: CapturedBody;
}

interface HttpTransaction {
  id: string;
  revision: number;
  sessionId: string;
  generation: number;
  source: {
    deviceSerial: string;
    pid: number;
    requestTid?: number;
    responseTid?: number;
    tag: string;
    format: 'okhttp' | 'ktor-default';
    library: 'okhttp' | 'ktor' | 'unknown';
  };
  method?: string;
  url?: string;
  responseUrl?: string;
  timestamp: { rawDevice: string; deviceEpochMs?: number; receivedAtMs: number };
  responseTimestamp?: { rawDevice: string; deviceEpochMs?: number; receivedAtMs: number };
  request?: HttpMessage;
  response?: HttpMessage & { statusCode: number; statusText?: string };
  outcome: 'pending' | 'response-observed' | 'transport-failed' | 'unknown';
  capture: 'open' | 'closed' | 'incomplete';
  correlation: {
    confidence: 'heuristic' | 'ambiguous' | 'unmatched';
    reason: string;
    candidateIds?: string[];
  };
  timing?: {
    headersMs?: number;
    totalMs?: number;
    source: 'logged';
  };
  failure?: string;
  warnings: string[];
}
```

Body/headers are absent or unknown when not logged; only explicit evidence justifies empty. HTTP 4xx/5xx are observed HTTP responses, not transport failures. Transaction IDs are locally generated, unrelated to server IDs. UI keys use ID, never URL or list index. Types are the intended contract, not executable implementation in this design document.

## 9. Resource bounds and update protocol

Initial defaults, to be benchmarked and adjustable within safe validated limits:

| Resource | Initial bound |
| --- | --- |
| Retained transactions, including active ones | 5,000 |
| Total retained text payload in worker store | 64 MiB |
| Total summary metadata | 8 MiB |
| Each request/response body | 256 KiB UTF-8 |
| Metadata per transaction, including headers | 32 KiB |
| URL | 8 KiB |
| Active correlation/section entries | 256 each, references into store |
| Incomplete physical line | 1 MiB |
| Temporary framed input queue | 2 MiB |
| Diagnostic ring | 100 entries / 64 KiB, whichever is first |
| Summary publication interval | 100 ms |
| IPC batch | 256 KiB serialized data |
| Outstanding summary batches | 1 per renderer |

The store enforces count and aggregate byte budgets together. Evict oldest closed entries first, then oldest active entries if necessary; remove all indexes and candidate references and increment visible counters. Per-body/metadata overflow produces explicit truncation warnings. Active buffers count against aggregate budgets, not just completed transactions. UTF-8 byte budgets describe payload retention, not process RSS; JavaScript strings, objects, Chromium and IPC copies add overhead.

Worker owns canonical data. Main forwards bounded messages and keeps no transaction history. Renderer retains summaries only and one selected detail, with a maximum one in-flight detail request. Parsed/pretty JSON is computed lazily in the worker, cached only for the selected revision, and output-capped at 1 MiB; cap exceedance falls back to raw text with a message. Never pretty-print every incoming body. The viewer does not render thousands of nested JSON tree nodes.

Every event has session ID, generation, and sequence. Summary patches contain upserts and removed IDs. One batch remains in flight until acknowledged by the renderer. While waiting, coalesce latest revisions by ID in a bounded map; after 1 second without acknowledgment, stop publishing and mark the renderer stale. Overflow replaces queued deltas with a request for a fresh chunked summary snapshot; it does not grow an unbounded IPC queue. Snapshot begin/chunks/end have a snapshot ID and bounded staging budget. Updates during a snapshot are coalesced; sequence gaps or generation mismatch trigger resynchronization. Filter changes use a query revision; stale query responses are discarded. Only summaries matching current worker-side filters are sent, preserving full-URL search without storing body content in React. Selected detail/pretty-body replies use the same 256 KiB chunk bound, with a separate request ID and a maximum 2 MiB assembly budget; cancel obsolete selection requests and discard their chunks.

If stream consumption cannot keep up beyond the framed-input budget, drop whole queued records, count the loss, and invalidate active parsing state before resuming. Do not indefinitely pause adb stdout and assume the device's own buffers cannot overflow. UI shows dropped/evicted/truncated counts, retained count, and capture state. Follow-latest changes scroll behavior only; it does not pause ingestion. MVP has Start/Stop, not an ambiguously defined Pause button.

## 10. UI and interaction design

One primary workspace with a connection/settings panel, not a multi-screen dashboard. Native window controls; initial size 1440x900 and supported minimum 960x640. Title and capture state at top, device/PID/tag selection and start/stop controls beneath, then search/filter toolbar, then request list and inspector. Below 1100px use a full-width list and a switchable full-width inspector with an obvious Back control.

Wide workspace: roughly 55% request list and 45% inspector. List columns: method, URL, status, duration, timestamp, with a small quality indicator. All fields are text as well as color. GET blue, POST green, PUT amber, PATCH violet, DELETE red, and other methods neutral. HTTP failures and transport failures remain visually distinct.

Rows are fixed-height and virtualized. Clicking a row or its labeled disclosure button expands that transaction into the adjacent inspector; clicking its disclosure again collapses it. At most one expanded transaction, so expanding does not destabilize virtual row measurements. Selected URL is fully visible with wrapping and Copy; list URL can ellipsize. Inspector contains summary metadata, request and response tabs, expandable header/body sections, raw/pretty toggle, timing labels, and readable capture warnings.

No fake charts, decorative metrics, remote fonts, or heavy editor. Use system UI font for chrome, locally available monospace fallbacks for technical data, dark slate backgrounds, subtle separators, and restrained blue action accents. CSS variables provide semantic colors and spacing. The UI skill found applicable dark/operational color guidance, but its generated landing-page layout and decorative font recommendations were unsuitable and are intentionally not adopted.

Accessibility: visible focus, keyboard-accessible controls, aria-expanded on disclosure, labels on icon buttons, minimum 4.5:1 normal-text contrast, status conveyed in text, and reduced-motion support. Arrow keys move row selection; Enter opens, Escape closes; Ctrl/Cmd+F focuses search. Use a documented single-select listbox pattern with stable row IDs and aria-selected, ensuring the active row is mounted during keyboard navigation. Separate row disclosure as needed without conflicting nested interactive semantics. Do not announce every log line to screen readers; announce connection state changes and user-triggered actions only.

States to design and verify: ADB missing, no devices, unauthorized/offline device, connected with no HTTP logs, capture active, stopped history, filters with zero matches, ambiguous/partial transaction, selected item evicted, disconnected, and demo mode. Empty capture state links to the logging setup guide and explains that ADB connectivity alone does not enable HTTP logging. Demo mode is visibly labeled and never mixes fixture rows into a live capture.

Display captured secrets locally as recorded, because inspecting actual requests is the app's purpose. Do not persist payloads, place them in diagnostics, or claim redaction that is not implemented. Copy only on user action. Documentation recommends app-side header sanitization for sensitive values; payload export is deferred.

## 11. Libraries and project structure

Use Electron + TypeScript strict mode + React, electron-vite for separate main/preload/renderer bundles, Zustand for renderer state, TanStack Virtual for rows, small Lucide icon imports, plain CSS tokens, and Zod for IPC/settings validation. Use Node built-ins for subprocesses, streams, workers, and IDs. ADB itself handles the Android protocol; an extra ADB client package is unnecessary for this command set. Use Vitest and React Testing Library for targeted tests and Playwright's experimental Electron support for smoke coverage; retain a documented manual packaged smoke check if automation is incompatible with the chosen supported Electron version. Use the current stable electron-builder for the Windows installer, not its unreleased next-version documentation. Resolve mutually compatible current stable versions during implementation and commit the lockfile; do not guess version pins in the design.

```text
logcat-studio/
  package.json
  package-lock.json
  electron.vite.config.ts
  electron-builder.yml
  tsconfig.json
  tsconfig.node.json
  tsconfig.web.json
  vitest.config.ts
  playwright.config.ts
  README.md
  .gitignore
  resources/
  src/
    shared/
      model.ts
      contracts.ts
      limits.ts
    main/
      index.ts
      window.ts
      ipc.ts
      settings.ts
      capture-client.ts
    preload/
      index.ts
      index.d.ts
    capture/
      worker.ts
      adb/discovery.ts
      adb/process.ts
      adb/capture.ts
      logcat/decoder.ts
      logcat/framer.ts
      logcat/record.ts
      parsers/types.ts
      parsers/okhttp.ts
      parsers/ktor.ts
      parsers/router.ts
      correlation.ts
      store.ts
      filters.ts
      publisher.ts
    renderer/
      index.html
      src/
        main.tsx
        App.tsx
        state/store.ts
        hooks/useCapture.ts
        components/ConnectionPanel.tsx
        components/CaptureToolbar.tsx
        components/FilterBar.tsx
        components/RequestList.tsx
        components/RequestRow.tsx
        components/RequestInspector.tsx
        components/HeaderTable.tsx
        components/BodyViewer.tsx
        components/EmptyState.tsx
        styles/tokens.css
        styles/app.css
  tests/
    fixtures/okhttp/
    fixtures/ktor/
    fixtures/logcat/
    unit/
    integration/
    e2e/
    performance/
  docs/
    android-logging-setup.md
    architecture.md
    compatibility.md
    superpowers/specs/2026-12-03-http-log-viewer-design.md
    superpowers/plans/
```

Paths are proposed responsibilities; the builder can consolidate trivial modules without changing boundaries. The architecture article should teach the actual implementation through one order-creation request from adb stdout to rendered row, and include runnable development commands and representative code references.

## 12. Security and packaging

Use contextIsolation=true, nodeIntegration=false, sandbox=true. Serve packaged assets from a trusted app protocol with path traversal protection and an explicit content security policy; allow only the known dev-server origin in development. Deny unexpected navigation, window creation, and permissions. Never use dangerouslySetInnerHTML for log content. Validate IPC sender/frame, arguments, response size, IDs, and lifecycle state; TypeScript alone does not validate external data.

Persist only settings (ADB path, last selected serial, bounded limits/theme preferences) in the app user-data directory, never payloads. Treat stale paths/devices as recoverable configuration errors. Run a supported stable Electron and compatible build chain. Bundle the worker and preload explicitly and smoke-test the packaged paths, not just dev-server operation. Provide an unsigned local Windows build first; signing, installer reputation, and auto-updates require later release configuration and are not implied by local build success.

## 13. Validation and acceptance

### Parser correctness

Fixture tests for every claimed format and level; duplicate headers; bodies with colons, braces and marker-like text; minified/pretty JSON; arrays/scalars; non-JSON and invalid JSON; omitted binary/encoded/streaming bodies; missing starts/ends; response-only and failure-only rows; statuses without reason phrases; redirects; repeated URLs; reversed concurrent responses; changed threads; metadata continuations; malformed logcat; all chunk splits for a representative UTF-8 record; limits and expiration with fake clocks. Noise-only fixtures emit zero transactions. Ambiguous fixtures must never silently become certain matches.

### Lifecycle and protocol

Fake ADB executable or injected process runner verifies argv, unauthorized/offline discovery, ENOENT, command timeouts, stderr bounds, rapid start/stop, stop during start, exit/disconnect, clear barrier, stale generations, worker failure, child cleanup, slow renderer, snapshot recovery, filter revision races, and selected record eviction. Test shell-like serial/path input is rejected or passed strictly as a data argument, never evaluated.

### UI and package

Meaningful component tests for combined filters, unknown body display, raw/pretty fallback, row disclosure, keyboard selection, and connection errors. Inspect desktop layout at 1440x900 and 960x640, focus order and contrast. Electron smoke test validates preload API, CSP, packaged worker startup, demo capture, and no browser console errors. No particular Android application, device, or sanitized log sample was supplied, so first delivery targets the documented fixture families rather than certifying one app. Real-device capture requires an available authorized device; report honestly when only fixtures/fake ADB were exercised. Lack of hardware does not block implementing and packaging the MVP, but hardware compatibility remains unverified and cannot be presented as production validation.

### Performance

Replay a deterministic mixed stream at a target 5,000 lines/second for 60 seconds and a 10x burst while exercising filters and selection. Include adversarial long lines and large bodies. Verify all configured retention/queue limits, no parser crash, responsive stop/clear, and visible accounting of dropped input. Measure parse throughput, IPC bytes/batch, capture-to-summary latency (target p95 <250 ms at steady load on the documented test machine), aggregate Electron process memory and worker heap, and post-eviction memory behavior. Targets are evaluation criteria, not claims of achieved performance. Do not equate 64 MiB retained payload with total application RAM.

### Delivery bar

Typecheck, targeted tests, production build, package smoke test, and documented results. No claim of production readiness without real-device coverage and benchmark evidence. Any unsupported format or unverified environment must be listed in compatibility notes.

## 14. Milestones after design approval

1. Scaffold build and typed process contracts; establish fixture-driven test harness.
2. Implement decoding, record framing, adapters, correlation, bounded store and limits with tests.
3. Add worker-owned ADB discovery/capture and lifecycle integration tests.
4. Add validated main/preload API, acknowledged batches, filters, detail queries and resynchronization.
5. Build dark React workspace, virtualization, inspector, empty/error states and demo capture.
6. Run integration/performance/package checks; document Android setup, limitations, and architecture with real code examples.

These are design milestones, not the detailed implementation plan. The Superpowers writing-plans workflow follows user approval of this document.

## 15. Decisions left to the builder

Choose compatible stable package versions, test helper naming, exact CSS spacing within the described density, internal parser helper signatures, and fixture organization. Tune performance limits only with recorded measurements; preserve bounded behavior and update docs if defaults change. Do not add persistence, proxying, custom Android SDKs, or additional capture devices without a scope change.

### Builder review disposition

A fresh reviewer identified session retention, same-URL thread tie-breaking, and required app/device validation as the remaining material questions. The architect resolved them above as proposed defaults: one retained session with explicit replacement on successful Start; never use TID alone to break a multiple-candidate tie; and general-purpose fixture coverage with separately reported available-device validation. These defaults are included in the design approval, rather than requiring a separate round of preference questions.

## 16. Primary references

- Android ADB: https://developer.android.com/tools/adb
- Android logcat formats and options: https://developer.android.com/tools/logcat
- OkHttp interceptor source (format is explicitly not a stable API): https://raw.githubusercontent.com/square/okhttp/master/okhttp-logging-interceptor/src/main/kotlin/okhttp3/logging/HttpLoggingInterceptor.kt
- Ktor logging setup: https://ktor.io/docs/client-logging.html
- Ktor logging source: https://raw.githubusercontent.com/ktorio/ktor/main/ktor-client/ktor-client-plugins/ktor-client-logging/common/src/io/ktor/client/plugins/logging/Logging.kt
- Node subprocess API: https://nodejs.org/api/child_process.html
- Electron security: https://www.electronjs.org/docs/latest/tutorial/security/
- Electron context isolation: https://www.electronjs.org/docs/latest/tutorial/context-isolation/
- electron-vite: https://electron-vite.org/guide/
- Zustand: https://zustand.docs.pmnd.rs/learn/getting-started/introduction.html
- TanStack Virtual: https://tanstack.com/virtual/latest/docs/introduction
- Zod: https://zod.dev/
- Vitest: https://vitest.dev/guide/
- Playwright Electron automation (experimental): https://playwright.dev/docs/api/class-electron
- electron-builder: https://www.electron.build/

Sources checked during design on 2026-12-03. Upstream main-branch source is evidence of format variation, not a substitute for pinned-version fixtures in implementation.
