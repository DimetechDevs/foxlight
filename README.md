<p align="center">
  <img src="site/icon.png" width="96" height="96" alt="Foxlight icon">
</p>

<h1 align="center">Foxlight</h1>

<p align="center">A personal Android app for streaming and downloading anime, built on a <a href="https://github.com/DimetechDevs/Kitsune">Kitsune</a> server.<br>Private, non-commercial, for family use.</p>

<p align="center">
  <img src="site/screenshots/home.jpg" width="220" alt="Home">
  <img src="site/screenshots/anime.jpg" width="220" alt="Anime page">
  <img src="site/screenshots/downloads.jpg" width="220" alt="Downloads">
</p>

## Features

| | |
|---|---|
| **Home**: today's spotlight, *Continue watching*, trending and all-time popular shelves. Cached, so it opens instantly and works offline. | <img src="site/screenshots/home-shelves.jpg" width="220" alt="Home shelves"> |
| **Forgiving search**: partial words and typos still match ("frierne" finds *Frieren*). Genre cards with cover art, browse by year, suggestions from what you watch. | <img src="site/screenshots/search-results.jpg" width="220" alt="Search with a typo"> <img src="site/screenshots/genres.jpg" width="220" alt="Genre cards"> |
| **Anime pages**: synopsis, rating, Sub/Dub switch, resume button, episode thumbnails; downloaded episodes are ticked. | <img src="site/screenshots/anime.jpg" width="220" alt="Anime page"> |
| **Player**: Material controls, ±10 s and double-tap seek, skip intro/outro, auto-next, subtitles, quality and speed. Swipe up/down on the left for brightness and on the right for volume. | <img src="site/screenshots/player.jpg" width="440" alt="Player"> |
| | <img src="site/screenshots/player-gestures.jpg" width="440" alt="Brightness gesture"> |
| **Mini player & PiP**: leaving the player shrinks the video into a draggable, resizable window; picture-in-picture and a media notification. | <img src="site/screenshots/mini-player.jpg" width="220" alt="Mini player"> |
| **Downloads**: choose the quality per download; segments are AES-128 encrypted and play only in-app. Pieces are fetched straight from the CDN when possible (several MB/s), with live speed in the notification. Each anime has its own collapsible folder, plus All/Sub/Dub filters. | <img src="site/screenshots/downloads.jpg" width="220" alt="Downloads"> |
| **Bulk delete**: select episodes or a whole season (long-press or *Select*), and confirm before anything is removed. | <img src="site/screenshots/downloads-select.jpg" width="220" alt="Selecting downloads"> |
| **Library & Settings**: watch history and saved shows; grouped settings with live server status, pickers for audio, subtitles, quality and download connections. | <img src="site/screenshots/library.jpg" width="220" alt="Library"> <img src="site/screenshots/settings.jpg" width="220" alt="Settings"> |

## Tech

- Expo SDK 58 · React Native 0.88 · expo-router · TypeScript
- TanStack Query (persisted cache) · Reanimated 4 · Gesture Handler 3 · expo-video
- Local native module `modules/kitsune-vault` (Kotlin): encrypted segment downloads, the download foreground notification, and the player's brightness/volume control
- Metadata from AniList, with Kitsu for typo-tolerant search; streams from the Kitsune server

## Build

Requirements: Windows with long paths enabled, Android Studio (JBR), and SDK CMake 3.31.6. See the notes at the top of `build-apk.ps1`.

```powershell
npm install
.\build-apk.ps1                       # bumps the version, builds a release APK -> .\foxlight_v<version>.apk
adb install -r foxlight_v1.0.26.apk   # or install over wireless adb
```

## Releases and the download page

APKs are published as GitHub Releases in the public [foxlight-releases](https://github.com/DimetechDevs/foxlight-releases) repo, together with a `version.json` describing the newest build. The app reads that file to show an "Update available" card, and the download page reads it for its Download buttons.

`site/` is the one-page download website (features, screenshots, install steps), hosted at [foxlight.22web.org](https://foxlight.22web.org) and on the home XAMPP. It holds no APK: free hosts like InfinityFree cap files at 10 MB.

```powershell
.\build-apk.ps1                 # -> foxlight_v<version>.apk
.\scripts\publish-release.ps1   # GitHub Release + version.json: this is what ships an update
.\scripts\publish-site.ps1      # only when the page changes: mirrors site\ to C:\xampp\htdocs\foxlight
```

After a page change, upload the `site\` files to foxlight.22web.org as well.

## Credits

Made by **Denard Dimetech**: [dimetechsolutions.tech](https://dimetechsolutions.tech) · [github.com/dimetechdevs](https://github.com/dimetechdevs)
