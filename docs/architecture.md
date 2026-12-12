# From logcat to an HTTP transaction

An Android app sends an order to an API. A developer wants to know which headers went out, whether the server accepted it, and what came back. Logcat contains the evidence, but also rendering messages, lifecycle events and unrelated background work.

LogCat Studio turns that stream into an inspection workspace. The difficult part is preserving what the evidence actually says.

## Start with process boundaries

```mermaid
flowchart LR
    Android[Android logcat] --> ADB[ADB child]
    ADB --> Worker[Capture worker]
    Worker --> Parser[Framing and HTTP states]
    Parser --> Store[Bounded transaction store]
    Store --> Main[Validated main-process IPC]
    Main --> Preload[Narrow preload API]
    Preload --> React[Virtual request list and inspector]
```

Electron main owns the window and lifecycle, while a worker owns capture. React receives small transaction summaries. Selecting an order fetches only that transaction's details, in bounded chunks. The worker remains the authoritative owner of captured bodies.

This separation serves two purposes. A large log burst does not run parser work on the renderer thread, and the renderer does not gain direct filesystem or process access. Context isolation and a sandboxed preload expose named operations instead of a generic IPC escape hatch. [Electron context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation/)

The corresponding code is in `src/main/index.ts`, `src/preload/index.ts`, and `src/capture/worker.ts`.

## Bytes are not log lines

Node delivers arbitrary chunks from a subprocess pipe. A chunk can end halfway through an Arabic character or in the middle of an HTTP header. `StringDecoder` preserves incomplete UTF-8 sequences, and `LogFramer` accumulates a bounded physical line before parsing its metadata.

The ADB invocation uses an executable and argument array:

```ts
spawn(path, args, {
  shell: false,
  windowsHide: true,
  signal
});
```

No shell interprets the device serial. Short-lived probes have timeouts and output budgets, and AbortSignal allows cancellation during startup. See `src/capture/adb.ts`.

Logcat metadata includes process and thread identifiers. The selected UTC format also adds a timezone offset, so the framer accepts timestamps such as `2026-12-03 08:20:30.123 +0000`. This detail matters: rejecting the prefix means rejecting every subsequent HTTP record. [AOSP log formatting source](https://android.googlesource.com/platform/system/logging/+/refs/heads/master/liblog/logprint.cpp)

## A body is a state, not a keyword

A line containing `"quantity": 2` has no HTTP keyword. It belongs in the viewer only because it occurs within a recognized body section from a known source.

The engine tracks request/response side, source, format, section phase and last activity. OkHttp direction/end markers and Ktor labels drive transitions. Ordinary header-looking text inside a body remains body text. Binary omissions and missing terminators produce explicit states rather than empty strings presented as complete data.

`src/capture/engine.ts` contains these transitions; `tests/engine.test.ts` provides executable examples. Format detection is separated from library attribution: Ktor can emit OkHttp-shaped logs, so the interface says “OkHttp format,” not “definitely Retrofit.”

## Matching is an evidence problem

If two simultaneous calls use the same URL, their response order need not match request order. URL-based FIFO matching can put the wrong response beside an order.

The engine considers session, PID, tag, format and captured URL. A unique candidate is an explicitly heuristic match. Multiple candidates remain ambiguous, even if one later expires. Expiration must not turn missing evidence into certainty.

The model therefore separates HTTP outcome, capture completeness and correlation confidence. A `200` response with a truncated body is still a successful HTTP response, but it is not a complete capture. A timeout in the parser means the response was not observed; it does not prove a network timeout occurred.

## Pretty printing must not change the evidence

The familiar `JSON.stringify(JSON.parse(body), null, 2)` can corrupt large numeric IDs and collapse duplicate keys. For a debugging tool, that is unacceptable.

LogCat Studio validates JSON grammar, then formats the original lexical tokens. Digits, duplicate keys, exponent spellings and string escapes survive. Formatting runs in a dedicated Web Worker for the selected body, and checks its output budget as it writes. Invalid or oversized output falls back to the captured raw text. See `src/renderer/src/format.ts` and `tests/format.test.ts`.

## Performance comes from limits and fewer copies

A virtual list limits mounted rows, but it does not bound the captured data. The store separately caps transaction count, aggregate payload, metadata and individual bodies. Old terminal rows are evicted before active ones; incomplete history cannot permanently occupy the entire store.

Body byte accounting is incremental. The engine does not reserialize an ever-growing JSON body for every incoming line, and ignored lines after truncation do not cause endless detail refreshes.

The publisher sends bounded patches and waits for acknowledgment. While waiting, only the latest desired summaries remain. A lost acknowledgment triggers bounded retries and resynchronization, so a stalled list does not silently remain frozen while capture continues. See `src/capture/publisher.ts`.

## What this architecture cannot promise

Logcat is a lossy text source, not a network protocol trace. The viewer cannot recover disabled logging, missing bytes, or arbitrary custom logger transformations. Identical marker-looking text in a body can be indistinguishable from a real boundary. Electron also carries a Chromium runtime, so payload bounds must not be advertised as total application RAM.

Those limits are documented and surfaced in the interface. The result is useful because it makes the captured evidence readable without pretending that missing information exists.
