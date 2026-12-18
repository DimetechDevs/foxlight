# Foxlight handover

## 2026-12-18 · Foxlight 1.0.52 installed

**Next step if asked to continue** — Measure the reported Downloads opening delay on the installed build. Compare first and repeat visits from Discover with saved episodes and an active download. Separate the 230 ms transition from time until rows respond. Inspect `src/app/(tabs)/downloads.tsx` and `src/lib/downloads.ts` before changing anything. No current blocker.

- The new floating pill in `src/components/tab-bar.tsx` retains Hugeicons, five labels and the download badge. The selection slides in sync with the shift animation in `src/app/(tabs)/_layout.tsx`. `src/app/_layout.tsx` slides detail screens, fades the player and positions toasts above the bar. Respect reduced motion and keep the mini-player clear of the bar.
- Expo lint, TypeScript, 20 mocked navigation scenarios, the ARM64 release build and signature verification passed. ADB installed the project-root `foxlight_v1.0.52.apk` (code 53) over 1.0.51 on Samsung SM-S908U. Verified cold launch, Home and Downloads selection, and two preserved episodes (191 MB). Returned to Home. Screenshots confirm the final states. Animation smoothness and reduced motion still need visual checks on device.
- Earlier player work in `src/lib/playback.tsx` keeps the preferred server and prepares the next episode. `src/app/watch.tsx` uses a texture view for the audio-only startup issue. Check consecutive streamed episodes and mini-player transitions if revisiting playback.
- `src/lib/download-limit.ts` and `src/lib/downloads.ts` handle busy servers with backoff and Retry-After for 429/503 responses. On 1.0.51, Frieren episodes 2 and 3 (dub, 360p) downloaded and played from in-app storage. Episode 3 resumed after pausing at 40% and played past the interruption at 16:07. Wi-Fi stayed connected for ADB. Throttling was simulated only, with no live busy-server response observed.
- Two-phone 5 GHz and fallback transfer verification remains open. Preserve private in-app media and separate link sharing. Check current ADB devices before installing. Changes remain uncommitted alongside earlier native and site work. No release was published.

## 2026-12-12 · Foxlight 1.0.49 installed and Discover verified

**First task next session** — The user reports a roughly one-second lag when opening Downloads. This is pending diagnosis. Reproduce on the Samsung with its existing downloads, measure the first visit and repeat visits from Discover, and compare time to visible, responsive rows. Profile initial rendering, section grouping and storage calculations in `src/app/(tabs)/downloads.tsx` and subscriptions in `src/lib/downloads.ts`. Fix the measured cause and verify on the phone with saved episodes and an active download. Preserve offline playback, series expansion, selection and in-app transfers.

- The Kairo layout was adapted to React Native with Foxlight's existing logic. Home in `src/app/(tabs)/index.tsx` now has the date under Foxlight, a six-second swipeable carousel with pause and reduced-motion support, and shelf links to Discover. Shared poster, continue-watching and tab components were updated. Keep Hugeicons for controls as in `src/components/icon.tsx` and `src/components/player-icon.tsx`.
- Discover in `src/app/(tabs)/search.tsx` and `src/lib/browse.ts` uses paginated results for genres, This year, For you and filtered searches, with 30 titles per request, retry and a Load more fallback. Live catalog tests confirmed page two. Tests with simulated responses covered duplicates, retry and the last page.
- Expo lint, TypeScript, Android bundling and the local release build passed. `foxlight_v1.0.49.apk` is in the project root. ADB confirmed version code 50, launch and automatic scrolling through title 51 in This year and 93 in Action on the Samsung SM-S926B. Two wireless ADB transports pointed to the same phone. Check current device IDs before installing.
- Changes remain uncommitted, including earlier native and site work. The previous hotspot band and two-phone transfer checks remain open.

## 2026-12-12 · Prefer 5 GHz for hotspot transfers

The user confirmed hotspot transfer now connects. The working connection used 2.4 GHz, and the user asked to prefer 5 GHz automatically.

- `TransferHotspot.kt` requests 5 GHz with automatic channel selection on Android 16 and later when supported. It retries on 2.4 GHz when Android rejects the 5 GHz start with a channel or generic failure.
- `TransferDirectGroup.kt` attempts a temporary 5 GHz Wi-Fi Direct group on Android 10–15, including the Samsung running Android 15. The receiver joins through Android Wi-Fi settings and uses the existing Foxlight PIN. The sender falls back to the system-managed local hotspot if a 5 GHz group cannot be started.
- No phone was connected over ADB during this change. Verify both phones are on an updated build, check the actual band on the receiver, and transfer a downloaded episode. Also verify the fallback on a phone or network that cannot start a 5 GHz group.

## 2026-12-10 · Hotspot connection still failing on the phones

Foxlight 1.0.45 (Android version code 46) is installed on the Samsung SM-S926B. ADB confirmed the installed version and the **Hotspot** receive screen with its eight-digit PIN field. The APK is also in the Samsung's **My Files → Downloads**, with a verified SHA-256 match to `foxlight_v1.0.45.apk` in the project root. The user subsequently reported that the hotspot is not connecting. The exact failure stage and the second phone's installed version and Android version are unknown.

- `src/app/transfer.tsx` offers Hotspot and Shared Wi-Fi modes. On the Android 15 Samsung, Android generates the hotspot network password. Foxlight displays it and separately generates an eight-digit pairing PIN. The receiving phone joins in Android Wi-Fi settings before entering the PIN in Foxlight.
- `TransferHotspot.kt` manages the Android local-only hotspot and resolves the receiver's Wi-Fi route. `SeriesTransfer.kt` uses that route for the transfer socket, keeps listening after a failed handshake, and sends media only after authentication. `TransferPairing.kt` binds the PIN proof to the temporary TLS certificate using Bouncy Castle J-PAKE. Media stays in each phone's private vault. The separate anime-link sharing flow remains available.
- Lint, typechecking, native Kotlin compilation, and the APK build passed. Desktop loopback tests confirmed wrong PIN and substituted certificate rejection. A correct PIN after a failed attempt transferred the complete test file and got an acknowledgement. Those tests did not exercise real Android hotspot creation, Wi-Fi association, or DHCP routing.
- Foxlight 1.0.43 shipped the episode and subtitle drawer redesign. Foxlight 1.0.44 shipped the Lockstep-inspired Settings redesign and was also copied into the Samsung's Downloads. The working tree remains uncommitted. No release was published.

When asked to resume, reproduce a single hotspot attempt with both phones. First determine whether the sender creates and advertises the hotspot, whether the receiver joins and gets an IPv4 address, or whether it joins but Foxlight cannot reach or authenticate the sender. Verify both phones are on 1.0.45 and capture the exact error plus relevant Android logs. Start with `TransferHotspot.kt` for creation and network selection, then check `SeriesTransfer.kt` for TCP and PIN pairing. Keep PINs and hotspot credentials out of logs and handover notes.

## 2026-12-10 · Player, series transfer, and Settings

This entry describes the initial player, transfer, and Settings implementation before the later releases above.

- `src/components/player-icon.tsx` and `src/app/watch.tsx` use Hugeicons for player controls, including the mini-player, with stronger play/pause contrast and visible 10-second seek labels.
- `src/app/anime/[id].tsx`, `src/lib/anime-link.ts`, and `src/app/(tabs)/search.tsx` share and open Foxlight series links. Pasting the shared message into Search also works.
- `src/app/(tabs)/downloads.tsx` groups episodes under expandable series rows. `src/app/transfer.tsx` exposes **Send downloads** and **Receive a series**. The sender shares a one-time pairing code. Both phones must be on the same Wi-Fi.
- The vault's `SeriesTransfer.kt` and `src/lib/downloads.ts` transfer completed episodes over a pinned TLS connection. The receiving app stages and validates files in private storage, rewrites playlist key URIs, stores the episode keys in SecureStore, and adds the episodes to Downloads. Existing download entries are skipped. The user wants media to stay in Foxlight without public file export.
- `src/app/(tabs)/settings.tsx` and `src/components/settings-list.tsx` improve grouped rows. `src/app/developer.tsx` is the dedicated Developer profile and contact page reachable from Settings. The UI was guided by Apple Create and the UX design standards.

Expo lint, TypeScript, Android bundling, and native vault Kotlin compilation passed. A simulated import verified key rebinding, duplicate handling, cleanup after an invalid playlist, and re-transfer. Live pairing, transfer, and offline playback on two phones remain unverified. The changes are uncommitted, and the separate site edits listed below are still present.

After resolving the hotspot connection, verify a series with multiple downloaded episodes and subtitles, play a received episode offline, and check cancellation, retry, and duplicate handling.

## 2026-12-05 · UX update installed

The December 5 UX changes shipped to the Samsung SM-S926B in Foxlight 1.0.41 (Android version code 42).

### Changes

- `src/app/(tabs)/index.tsx`, `src/components/continue-watching.tsx`, and `src/components/skeleton.tsx` put compact resume cards above Spotlight for returning viewers. Spotlight failures have inline recovery and a Downloads shortcut when completed episodes exist. “View series” opens the detail page.
- `src/components/tab-bar.tsx` gives all five tabs persistent labels and equal-width targets.
- `src/app/(tabs)/downloads.tsx` makes completed rows playable, groups episode metadata, and moves deletion into selection mode with confirmation.
- The local `build-apk.ps1` workflow advanced `app.json` and the generated `android/app/build.gradle` to 1.0.41. The resulting ARM64 APK is `foxlight_v1.0.41.apk` in the project root. This session installed it via ADB and did not publish a release.

### Verification and working tree

Expo lint, TypeScript, and the Gradle release build passed. Temporary mocked component checks covered fresh and returning Home states, failed and paused Spotlight requests, retry, navigation, playback routing, download selection, and all five tabs. On the phone, ADB confirmed version code 42, a successful cold launch, and a running process after startup.

The UX source changes and version update were uncommitted at closeout. Separate pre-existing site work was present in `site/index.html`, `site/chatgpt.html`, and `site/screenshots/index.html`.

### Resume

If asked to continue UX verification, start on the installed phone build. Enable large text and TalkBack, check the Downloads tab label, then resume an episode from Home and enter and exit download selection. Only startup was verified on the physical phone.

Follow the project's Expo SDK 58 documentation and lint/typecheck instructions. For future distribution work, reconcile the EAS guidance in AGENTS.md with the local APK workflow in README.md. The local release configuration uses debug signing. Check signing continuity before changing distribution credentials.
