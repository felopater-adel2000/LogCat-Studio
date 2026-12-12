# Supported formats and limits

## Tested format families

The automated parser fixtures are synthetic examples of upstream-style output, not a certification of every released library version.

| Input | Behavior |
| --- | --- |
| OkHttp directional request/status/end markers | Methods, URLs, headers, eligible text bodies, status and logged timings |
| OkHttp BASIC-style metadata without end markers | Immediate metadata display; completeness remains uncertain |
| OkHttp failures and body omissions | Transport failure or explicit omission; no invented HTTP status/body |
| Ktor default REQUEST/METHOD/RESPONSE/FROM sections | Reconstruct headers and BODY START/BODY END sections |
| Ktor response on another thread | Unique-candidate heuristic matching |
| Ktor OkHttp-shaped output | Parsed as OkHttp format; originating library is not asserted |
| Threadtime metadata, optional year/timezone | Supported, including UTC numeric offset |
| Arbitrary transport-byte splits | Incremental UTF-8 reconstruction |
| Custom prefixes | Recognized `HttpClient: ` prefix; arbitrary rewriting is not supported |

No proxy, certificate interception, application modification, or HTTP replay is performed.

## Deliberate behavior

- Duplicate headers and JSON keys are preserved.
- Bodies without logging evidence are unknown, not empty.
- JSON formatting changes whitespace only; large integer tokens remain exact.
- Repeated-URL ambiguity is preserved after candidate expiration.
- Redirected responses that cannot be linked from available text remain unmatched.
- Timing is shown only when logged. Header-arrival timing and body-end timing stay distinct.
- Android logger chunking may make the original newline boundary unknowable. Observed line separators are preserved; invalid JSON is shown raw.
- Missing closing markers and capture interruption remain visible.
- Closing the application discards capture history. A successful new capture replaces prior history.

## Resource policy

5,000 retained transactions; 64 MiB retained payload; 8 MiB summary budget; 256 KiB per body; 32 KiB header text per transaction; 8 KiB URLs; at most 256 active sections and pending correlations. Metadata and individual header counts are bounded. Oversized physical lines are dropped until the next delimiter and recorded as a discontinuity.

Detail transfer uses small chunks and a 4 MiB assembly ceiling to accommodate JSON escaping overhead. The selected pretty view has a 1 MiB output ceiling. No raw log history or captured payloads are written to disk by the application. Test artifacts contain only synthetic demo content and aggregate live statistics.

The worker processes streamed chunks synchronously with bounded retained state and native stream buffering; there is no additional application-level raw-input queue. At sustained overload, device/ADB buffers can still lose data without reporting an exact drop count. Displayed dropped counts cover losses detected by this viewer, not every possible upstream loss.

## Release scope

Initial release is Windows x64, unsigned. macOS/Linux code paths have not been packaged or certified. Automatic reconnect, package-name tracking, saved sessions, HAR export and custom structured Android log protocols are not included.

Read `validation.md` for the checks actually performed. A successful connection/start/stop test does not by itself certify your app's HTTP logging configuration.
