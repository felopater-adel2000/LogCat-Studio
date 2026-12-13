# LogCat Studio

A focused desktop inspector for Android HTTP logs, built with Electron, TypeScript and React.

Connect a device or emulator, start a capture, and inspect recognizable OkHttp/Retrofit and Ktor requests without the surrounding logcat noise. Includes a synthetic demo capture for exploring the interface without a device.

## Run the desktop app

Windows x64 builds are in `dist/`. Run `dist/win-unpacked/LogCat Studio.exe` directly, keeping the entire `win-unpacked` directory together. If present, `LogCat-Studio-Setup-1.0.0.exe` installs the app. This local build is unsigned.

1. Open **Connect device**. LogCat Studio finds ADB in Android SDK locations or PATH; use **Choose executable** if needed.
2. Enable USB debugging and accept the Android authorization prompt. Select a ready device or emulator.
3. Enable HTTP logging in your debug Android app. See [Android logging setup](docs/android-logging-setup.md).
4. Click **Start capture** and use your Android app. Select a row to inspect request and response headers and bodies.

**Explore demo capture** loads 36 synthetic exchanges. Demo data is explicitly labeled and never mixed with a live session.

## Features

- Live ADB logcat streaming, device selection, optional PID and logger-tag restrictions.
- Stateful OkHttp-style and Ktor-default parsers, multiline bodies, duplicate headers, transport failures and omitted-body markers.
- Colored methods, status codes, logged timing, full captured URLs and source metadata.
- URL/method/status search, multiple-method filtering, status families and any exact HTTP status from 100–599.
- Inspect **Request Header**, **Request Body**, **Response Header**, and **Response Body** in one row of tabs. Use the left and right arrow keys to switch between focused tabs. Body tabs support Pretty and Raw views.
- Drag the divider left to widen Request Details or right to widen the request list. Double-click to restore the default split. With the divider focused, use the arrow keys, Home or End.
- Pretty formatting preserves numeric token precision, duplicate JSON keys and original string escapes.
- Explicit unknown, omitted, truncated, incomplete and ambiguous states.
- Virtualized rows, bounded history, incremental body accounting and acknowledged UI updates.
- Dark workspace, keyboard navigation, compact inspector layout and reduced-motion support.

## Capture behavior

One session is retained in memory. **Stop capture** preserves its history. **Start new capture** replaces it after startup succeeds; **Cancel startup** preserves the prior history. **Clear** resets the current history and parser state. Closing the app discards captured traffic. Only the ADB executable preference is saved.

Default limits are 5,000 transactions, 64 MiB retained text payload, and 256 KiB per request/response body. These are storage bounds, not the application's total RAM usage. Eviction and truncation are visible in the status bar. Follow latest controls scrolling, not capture.

This is a log viewer, not a proxy. It cannot recover content the app did not log. Without request IDs, simultaneous requests to the same URL can be ambiguous; LogCat Studio does not silently pair them by arrival order. See [compatibility and limits](docs/compatibility.md).

## Development

Requires Node.js 22.12 or newer compatible with the locked toolchain. Node 22.18 was used for development.

```powershell
npm ci
npx install-electron --no
npm run dev
```

If a parent application sets `ELECTRON_RUN_AS_NODE`, remove it from the terminal environment before launching Electron:

```powershell
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
```

For a managed network whose certificate authority is trusted by Windows but not bundled with Node, use Node's system certificate store; do not disable TLS verification:

```powershell
$env:NODE_OPTIONS = '--use-system-ca'
```

## Verification and packaging

```powershell
npm test
npm run typecheck
npm run build
node tests/split-view.mjs
npm run smoke
npm run benchmark
npm run pack
npm run dist
```

`npm run smoke` opens an Electron window, exercises demo/filter/inspector/copy/clear flows and closes it. It copies synthetic demo values to the system clipboard. `node tests/live-smoke.mjs` explicitly tests a short capture on the first authorized device, so run it only when that device is intended for testing. It reports counts and lifecycle state, never captured payloads.

To test the packaged executable:

```powershell
$env:LOGCAT_STUDIO_EXE = (Resolve-Path 'dist/win-unpacked/LogCat Studio.exe').Path
npm run smoke
Remove-Item Env:LOGCAT_STUDIO_EXE
```

The dependency lockfile includes patched packaging-dependency overrides. Recheck tests and packaging when changing them. See [validation results](docs/validation.md) for measured outcomes and remaining limits.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/shared/` | Transaction model, limits and runtime-validated IPC contracts |
| `src/capture/adb.ts` | Discovery, bounded commands and shell-free process creation |
| `src/capture/framer.ts` | UTF-8 decoding and logcat metadata framing |
| `src/capture/engine.ts` | Stateful format parsing, correlation and expiration |
| `src/capture/store.ts` | Retention budgets and filtering |
| `src/capture/publisher.ts` | Acknowledged bounded update batches and retry recovery |
| `src/capture/worker.ts` | Capture lifecycle, command serialization and detail queries |
| `src/main/` / `src/preload/` | Desktop lifecycle, trusted asset protocol and narrow bridge |
| `src/renderer/src/` | Workspace, virtualized request list and inspector |
| `tests/` | Parser, process, publisher, formatter and desktop checks |

Read [From logcat to an HTTP transaction](docs/architecture.md) for the article-style architecture walkthrough.
