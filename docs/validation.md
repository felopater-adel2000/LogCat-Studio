# Validation results

## LogCat Studio 1.0.0 on Windows x64, 2026-12-12

TypeScript and all 33 tests passed. The packaged app opened with the LogCat Studio title and loaded 36 demo requests. The sidebar name fit at both 1440×900 and 960×640. The installer and executable both report LogCat Studio as their product name.

The unsigned installer `LogCat-Studio-Setup-1.0.0.exe` is 124,582,415 bytes. Its SHA-256 checksum is `0441BAEBCF02F0AD2EE0360EF21297FE5C29BCCB0F989D5399BEB06EB48DCD78`. Installation over a previous version was not tested.

## Earlier HTTP Lens build

Validated on Windows x64 on 2026-12-03. These are observed results, not a claim that every Android logger or operating system is supported.

## Automated checks

| Check | Result |
| --- | --- |
| `npm test` | 33 tests passed across four files |
| `npm run typecheck` | Passed |
| `npm run build` | Passed; main, capture worker, sandboxed preload and renderer artifacts generated |
| Development-build Electron smoke | Passed |
| Packaged `HTTP Lens.exe` smoke | Passed with no renderer page errors |
| `npm audit` | 0 reported vulnerabilities after patched dependency overrides |
| Windows NSIS installer build | Passed; unsigned local installer generated |

The desktop smoke exercises the actual Electron window: demo capture, URL filtering, request/response details, raw/pretty view, URL and header clipboard operations, compact 960x640 layout, multiple methods, arbitrary exact status, status family filtering, clear, and the connection dialog. Screenshots and raw reports are in `artifacts/`.

The installer itself was built, but was not installed into the user's system. The application inside the generated `win-unpacked` distribution was launched and tested directly.

## Live ADB check

An authorized Samsung SM-M127F was available. The live test verified discovery, capability probing, cancellation during startup without replacing demo history, capture startup, parsing of 1,004 logcat records, and clean stop.

No HTTP transactions were emitted in that short device capture. Consequently, live ADB transport/framing/lifecycle are verified, while HTTP request/response reconstruction is validated through synthetic fixtures and the demo. The test reports device model and counts, not payloads or the device serial. No Android app was modified and no device logs were cleared.

## Parser performance

The final accelerated replay fed 300,000 mixed HTTP/noise lines while retaining at most 5,000 transactions:

- Elapsed: 11,210 ms; approximately 26,761 lines/second.
- p95 processing time per 1,000-line batch: 90 ms.
- Retained: 5,000 transactions, approximately 5.22 MiB accounted payload.
- Evicted: 25,000 transactions; no unexpected parser failure.
- Multiline body runs: 2,000 lines in 52 ms; 4,000 in 148 ms; 8,000 in 148 ms; 32,000 in 458 ms, truncated at exactly 262,144 captured bytes.

This run overlapped packaging activity. It is an accelerated parser benchmark, not a 60-second rate-limited capture, an end-to-end UI latency measurement, or a comparison with Android Studio. Reproduce with `npm run benchmark`; expect machine/load variation.

Electron process working-set snapshots are recorded in `artifacts/smoke-results.json`. These include Chromium/GPU/utility processes and may count shared pages across processes. The 64 MiB retention setting is not a total-RAM limit, and no lower-RAM-than-Android-Studio claim has been established.

## Independent review and fixes

A fresh reviewer inspected the implementation. All material findings were addressed with regression coverage:

- Preserve repeated-URL ambiguity after candidate expiration.
- Preserve large numeric tokens, duplicate keys and escape spellings in pretty JSON; bound expansion while formatting.
- Evict expired/incomplete history instead of letting it monopolize storage.
- Account for growing body bytes incrementally; ignore additional truncated content without repeated revisions.
- Cancel startup probes before session replacement.
- Retry lost summary acknowledgments with bounded resynchronization.
- Surface ambiguous transport failures and their candidates.

The requested header-copy, multiple-method and arbitrary-status controls were also completed and covered by the desktop smoke. Runtime testing separately found and fixed stderr-based logcat help, UTC timezone prefixes, and clipboard permission handling.

## Implementation decisions and remaining limits

- Execution continued after the user's explicit request for the final product; no second planning approval was requested.
- Work remains in the requested project directory. It was not a Git repository, so no commits, branch, or PR were created.
- Selected-body formatting uses a renderer Web Worker rather than the capture worker. This avoids transferring both raw and formatted body copies over the bridge, at the cost of a short-lived worker.
- Detail assembly is bounded at 4 MiB rather than the design's initial 2 MiB, accounting for JSON escaping overhead. Individual body limits remain unchanged.
- The raw stream relies on Node's native stream buffering, with bounded framing and capture state. Detected oversized-record losses are counted; unknown upstream drops cannot be counted reliably.
- Automatic acknowledgment recovery uses bounded retries followed by a fresh query reset rather than a separate snapshot negotiation protocol.
- Application behavior was checked at desktop and compact sizes. No macOS/Linux packaging or signed-release workflow was performed.
- Forced worker-crash/orphan-cleanup behavior was inspected in code but was not deliberately triggered in the desktop runtime. Ordinary cancellation and stop were exercised on the connected device.
- No real production app's full HTTP flow was certified; custom logger output and unsupported formats may require additional fixtures.

No remaining reviewer-reported code defect is intentionally deferred. These validation limits remain explicit rather than being described as production certification.

## Installer integrity

`HTTP-Lens-Setup-1.0.0.exe` — 124,665,442 bytes.

SHA-256:

```text
AC7184E3B65532DB762A5AA5824283FF4354685B56A49F716FA2EEBEDB10C92A
```
