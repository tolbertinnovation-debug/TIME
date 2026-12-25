# TIME Learning for Android

The Android app for the TIME Learning platform (https://learn.timeliberia.org).

The app opens the platform full screen in its own web view (`WebActivity`), with no address
bar, white system bars and its own icon. The web view adds `TIMELearningApp/<version>` to its user
agent; the platform sees it and switches to its **app layout**: a slim top bar, a tab bar along the
bottom (Home, Classes, Messages, Alerts, More) and no website footer (see `AppTabs` and the
"App layout" section of `platform/src/app/globals.css`). Every change to the platform reaches the
app at once, so the app only needs a new release when something in this folder changes.

Versions 1.0.0 to 1.0.2 were a Trusted Web Activity (the platform in Chrome). That crashed on a
real phone in a way simulated phones could not reproduce, while the app's own web view worked, and
the platform uses nothing that only Chrome offers, so from 1.0.3 the app uses its own web view.

| | |
|---|---|
| Package name | `org.timeliberia.learn` (fixed for ever once on Google Play) |
| Opens | https://learn.timeliberia.org/dashboard |
| Links opened in the app | every `https://learn.timeliberia.org/...` link, for example from WhatsApp |
| Minimum Android | 7.0 (API 24) |
| Target | API 36 |
| Other sites | open in the phone's browser |
| No internet | a "You're offline" page with *Try again* |
| Voice notes and calls | the platform may use the microphone and camera; Android asks the person the first time |
| Incoming calls | ring with the app closed or the phone locked, once Firebase is set up (below) |
| Downloads | saved to the phone's Downloads folder (Android 10 and later) |

## How the app proves it belongs to the platform

`platform/public/.well-known/assetlinks.json` lists the SHA-256 fingerprints of the keys allowed
to sign the app. Android uses it to open `learn.timeliberia.org` links straight in the app.

It must list:

1. the **upload key** (already listed), used to sign the files uploaded to Google Play, and
2. the **app signing key** that Google Play creates. Copy it from Play Console:
   *Test and release → App integrity → App signing → App signing key certificate → SHA-256*,
   and add it to the list.

## Calls (from version 1.1.0)

- **Ringing.** The platform sends the call's id through Firebase Cloud Messaging (`CallPush`). The app
  asks the platform who is calling (`Calls`), then rings with a call notification and `RingActivity`,
  also over a locked phone. Google never gets names. With the app in front, the platform shows the call.
- **No Firebase file in this project.** The platform gives the app the project's details when someone
  signs in (`Push`), so Firebase can be set up or changed without a new app. See "Ringing with the app
  closed" in `platform/docs/DEPLOY.md`.
- **During a call**, `InCallService` keeps the microphone working with the phone locked or another
  app in front, and shows "Call in progress".
- **Pages and app** talk through `TIMEApp` (AndroidX WebKit), which only learn.timeliberia.org can reach.

Google Play asks for two declarations with this version: the *full-screen intent* permission (calls)
and the *microphone foreground service* (keeps a call going). In *Data safety*, add the device ID used
for notifications.

## New messages (from version 1.2.0)

`Messages` shows one notification for each chat with something new: who wrote, not what. Google
carries only the chat's id, and the app asks the platform (`/api/messages/news`). Opening the app clears
them. People turn them off under *Your account*, or in the phone's settings under *New messages*.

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

`TimeApp` saves the details of any crash. On the next launch, `WebActivity` shows
`ProblemActivity` first. That screen explains what happened, lets the person send the details to
TIME (for example on WhatsApp) or open the platform in the browser, and then carries on.

## Tests

`./gradlew testReleaseUnitTest` starts the app on simulated phones (Robolectric) running Android 8,
11, 13, 15 and 16: it must open the dashboard and tell the platform it is the app, open platform
links (and only those), show the offline page, show the crash screen after a crash, and ring, answer,
decline and keep a call going. CI runs
them on every pull request.

Code shrinking (R8) is switched off on purpose, so the release runs exactly the code the tests run.

## A new release

1. Raise `versionCode` by one (and `versionName` if you like) in `app/build.gradle.kts`.
2. Build the `.aab` as above and upload it in Play Console.

## Account deletion

Google Play requires a way to delete an account from inside the app and on the web. Both are
on the platform: *Your account → Delete your account*, and the public page
https://learn.timeliberia.org/account-deletion.
