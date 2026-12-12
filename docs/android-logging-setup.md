# Enable Android HTTP logging

LogCat Studio observes existing log output. ADB connectivity does not enable HTTP logging automatically. Use logging in debug builds and sanitize credentials before they reach logcat.

## Retrofit / OkHttp

Use an `okhttp3.logging.HttpLoggingInterceptor` version compatible with the app's OkHttp version. Retrofit uses the configured OkHttp client.

```kotlin
val logging = HttpLoggingInterceptor().apply {
    level = if (BuildConfig.DEBUG) {
        HttpLoggingInterceptor.Level.BODY
    } else {
        HttpLoggingInterceptor.Level.NONE
    }
    redactHeader("Authorization")
    redactHeader("Cookie")
}

val client = OkHttpClient.Builder()
    .addInterceptor(logging)
    .build()

val retrofit = Retrofit.Builder()
    .baseUrl("https://api.example.test/")
    .client(client)
    // Add the converter appropriate for your app.
    .build()
```

BODY includes headers and eligible text bodies. Encoded, binary, streaming, one-shot or duplex content may be omitted. A redacted value stays redacted in LogCat Studio. Do not add the same logging interceptor twice.

The emitted text format is explicitly not a stable API across all versions. Reference: [OkHttp logging implementation](https://github.com/square/okhttp/blob/master/okhttp-logging-interceptor/src/main/kotlin/okhttp3/logging/HttpLoggingInterceptor.kt).

## Ktor Client

Add the Ktor client logging artifact at the same version as your other Ktor artifacts. Route the logger to Android logcat; a missing SLF4J backend may otherwise emit no useful logs.

```kotlin
val client = HttpClient {
    if (BuildConfig.DEBUG) {
        install(Logging) {
            level = LogLevel.ALL
            logger = object : Logger {
                override fun log(message: String) {
                    android.util.Log.d("HttpClient", message)
                }
            }
            sanitizeHeader { name ->
                name.equals("Authorization", ignoreCase = true) ||
                    name.equals("Cookie", ignoreCase = true)
            }
        }
    }
}
```

Imports come from `io.ktor.client`, `io.ktor.client.plugins.logging`, and the engine used by your app. ALL includes headers and bodies; BODY does not imply headers in every format/version. Very long messages may be truncated by Android or your logging backend. Arbitrary chunk boundaries cannot always be reconstructed losslessly.

Reference: [Ktor client logging documentation](https://ktor.io/docs/client-logging.html).

## Connect and troubleshoot

1. Install Android SDK Platform-Tools. Android Studio installations commonly already include them.
2. On a physical device, enable Developer options and USB debugging. Connect with a data-capable cable and accept the authorization prompt.
3. In LogCat Studio, open Connection settings and Refresh. Select a device whose state is `device`.
4. Leave PID and tags empty for the first capture. Restrict them once traffic is visible.
5. Start capture and trigger requests in the Android app.

If a device is unauthorized, unlock it and accept the prompt. Offline devices need reconnection. If capture is active but no HTTP rows appear, check the Android logging level, the client actually used by Retrofit/Ktor, the logger backend, and optional PID/tag filters. A restarted Android process gets a new PID.

LogCat Studio never clears logcat and stops only its own client process. Android's log buffers may contain earlier messages; the initial tail can include up to 1,000 recent records. Device timestamps identify when messages were logged, not necessarily when the desktop app received them.
