# TIME Learning for Android

The Android app for the TIME Learning platform (https://learn.timeliberia.org).

It is a **Trusted Web Activity**: the app opens the platform full screen in the phone's own
browser engine, with no address bar, its own icon and splash screen, and the platform's
notifications. Every change to the platform reaches the app at once, so the app only needs a
new release when something in this folder changes.

| | |
|---|---|
| Package name | `org.timeliberia.learn` (fixed for ever once on Google Play) |
| Opens | https://learn.timeliberia.org/dashboard |
| Links opened in the app | every `https://learn.timeliberia.org/...` link, for example from WhatsApp |
| Minimum Android | 7.0 (API 24) |
| Target | API 36 |
| Library | `com.google.androidbrowserhelper:androidbrowserhelper` |

On a phone with no browser that supports Trusted Web Activities, the app falls back to a
built-in WebView.

## How the app proves it belongs to the platform

`platform/public/.well-known/assetlinks.json` lists the SHA-256 fingerprints of the keys allowed
to sign the app. Without a matching fingerprint the app still works but shows an address bar.

It must list:

1. the **upload key** (already listed), used to sign the files uploaded to Google Play, and
2. the **app signing key** that Google Play creates. Copy it from Play Console:
   *Test and release → App integrity → App signing → App signing key certificate → SHA-256*,
   and add it to the list.

## Building

Needs Java 17 or later and the Android SDK (platform 36). Point Gradle at the SDK with
`ANDROID_HOME` or a `local.properties` file containing `sdk.dir=...`.

The upload key is **never** kept in this repository. Give its location and password either in
`android/keystore.properties` (ignored by git):

```properties
storeFile=/full/path/to/time-learning-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

or as the environment variables `TIME_UPLOAD_KEYSTORE`, `TIME_UPLOAD_STORE_PASSWORD`,
`TIME_UPLOAD_KEY_ALIAS` and `TIME_UPLOAD_KEY_PASSWORD`. Then:

```sh
cd android
./gradlew bundleRelease    # app/build/outputs/bundle/release/app-release.aab, for Google Play
./gradlew assembleRelease  # app/build/outputs/apk/release/app-release.apk, to install directly
```

Without a key, Gradle still builds, but the release files are unsigned.

## If the app stops

`TimeApp` saves the details of any crash. On the next launch, `StartActivity` shows
`ProblemActivity` instead of trying again. That screen explains what happened, lets the person
send the details to TIME (for example on WhatsApp), and offers **simple mode**: `WebActivity`,
the platform in the app's own web view, used from then on for that version. A newer version
tries Chrome again.

## Tests

`./gradlew testReleaseUnitTest` starts the app on simulated phones (Robolectric): one with
Chrome, where it must hand the platform and its splash screen to Chrome, and one with no
browser, where it must open its own web view. It also checks the crash screen and simple mode.
CI runs them on every pull request.

Code shrinking (R8) is switched off on purpose, so the release runs the same code as these tests.
Version 1.0.0 was shrunk and crashed on a phone, while the same app unshrunk passes.

## A new release

1. Raise `versionCode` by one (and `versionName` if you like) in `app/build.gradle.kts`.
2. Build the `.aab` as above and upload it in Play Console.

## Account deletion

Google Play requires a way to delete an account from inside the app and on the web. Both are
on the platform: *Your account → Delete your account*, and the public page
https://learn.timeliberia.org/account-deletion.
