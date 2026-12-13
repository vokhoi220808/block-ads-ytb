<div align="center">
  <img src="icons/icon128.png" alt="YT AdShield Logo" width="96" height="96" />
  <h1>YT AdShield</h1>
  <p><strong>Manifest V3 YouTube &amp; YouTube Music Ad Blocker with SponsorBlock Integration</strong></p>

  <p>
    <a href="README.md">🇻🇳 Tiếng Việt</a> ·
    <a href="README.en.md"><strong>🇺🇸 English</strong></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-ef4444?style=for-the-badge" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Version-3.0.0%20Pro-10b981?style=for-the-badge" alt="Version 3.0.0 Pro" />
    <img src="https://img.shields.io/badge/Browser-Chrome%20%7C%20Edge%20%7C%20Brave-3b82f6?style=for-the-badge" alt="Chromium Browsers" />
  </p>
</div>

---

## Table of Contents

- [Overview](#overview)
- [Multi-Layer Architecture](#multi-layer-architecture)
- [Key Features](#key-features)
- [Installation](#installation)
- [Usage](#usage)
- [Project Structure](#project-structure)
- [Permissions and Privacy](#permissions-and-privacy)
- [Changelog](#changelog)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)

---

## Overview

**YT AdShield** is an open-source, lightweight **Manifest V3** browser extension designed for crash-free, smooth ad blocking across **YouTube** and **YouTube Music**. It operates across three coordinated layers (DNR network rules, `MAIN` world response filtering, and a buffer-aware player watchdog) while integrating **SponsorBlock** (with an inline **Undo** button) and an automatic *"Continue watching?"* confirmer.

## Multi-Layer Architecture

```mermaid
flowchart LR
    A["YouTube Network Requests"] --> B["Layer 1: Declarative Net Request (rules/yt-ads.json)"]
    B -->|Block ad domains and telemetry| X["Blocked"]
    B -->|Valid video payloads| C["Layer 2: MAIN World Interceptor (page-interceptor.js)"]
    C -->|Filter ytInitial, fetch, XHR and sendBeacon| D["Layer 3: Player Watchdog and DOM (ad-blocker.js)"]
    D -->|Skip ads, Shorts and idle prompts| E["Smooth, Crash-Free Player"]
    F["SponsorBlock API (sponsor.ajay.app)"] -->|Segment timestamps| D
```

## Key Features

| Category | Details |
| :--- | :--- |
| **Stealth Network Layer (DNR)** | Redirects YouTube's ad-bait scripts and probes (`ad_status.js`, `adsbygoogle.js`, `doubleclick/pagead/id`, `googlesyndication`, `adservice`) to local `200 OK` stubs (`stubs/`) in 0ms instead of triggering `ERR_BLOCKED_BY_CLIENT` delays. |
| **Stealth `MAIN` Interception** | Sets `window.google_ad_status = 1`, masks `Function.prototype.toString` as `[native code]`, and prunes `adPlacements`, `playerAds`, and `adSlots` across `ytInitialPlayerResponse`, `ytInitialData`, `JSON.parse` (`/youtubei/v1/watch` `multipart/mixed`), `Response.prototype.json`, and `XMLHttpRequest` while preserving `streamingData`, `playbackTracking`, and `playerConfig`. |
| **Safe Player Watchdog** | Observes `#movie_player` directly (zero main-thread lag); prioritizes skip buttons, only seeks/fast-forwards once the MSE buffer is ready (`readyState >= 2`), and reliably restores original audio/speed after ads end. |
| **UI, Shorts &amp; YT Music** | Hides feed/banner ads using a reversible CSS class (`.yt-adshield-hidden`, collapsing single ad cards with no grid gaps), auto-skips ad reels in YouTube Shorts, and hides promo banners on YouTube Music. |
| **Anti-Adblock Bypass** | Removes `ytd-enforcement-message-view-model` dialogs and resumes playback if YouTube pauses the video. |
| **6-Category SponsorBlock &amp; Undo** | Independently toggle 6 categories (`Sponsor`, `Self-Promo`, `Interaction`, `Intro`, `Outro`, `Filler`) across Videos &amp; Shorts with color-coded progress bar markers and an inline **Undo** button. |
| **Pro 3-Tab UI &amp; Full Dashboard** | 3-tab popup (*Overview*, *Protection*, *Channels &amp; Data*) with a **7-day activity chart**, instant **VI / EN** language toggle, and a full-page **Control Center (`options.html`)** with category breakdown &amp; live DNR/Cache diagnostics. |
| **Power-User Player Controls** | Auto-confirms *"Still Watching?"* dialogs, optional **Auto HD** (`1080p` / `2K` / `4K`), **Hide YouTube Shorts shelves**, and **Hide video end-screen cards**. |
| **Whitelist &amp; JSON Backup** | Auto-detects channels across Videos, Channel pages, Shorts, and YouTube Music plus manual `@handle` entry; export/import full config (`yt-adshield-settings.json`) and one-click restore defaults. |
| **Stats &amp; Shortcut** | Race-free serialized stats queue across multiple tabs (blocked today, total blocked, estimated time saved); quick toggle via `Alt + Shift + A`. |

## Installation

1. Clone or download this repository:
   ```bash
   git clone https://github.com/vokhoi220808/block-ads-ytb.git
   ```
2. Open any Chromium-based browser (**Chrome**, **Edge**, **Brave**) and go to `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `block-ads-ytb` directory.
5. Open or hard-reload YouTube / YouTube Music (`Ctrl + F5`).

## Usage

- **Quick Toggle**: Click the YT AdShield toolbar icon or press **`Alt + Shift + A`**.
- **Granular Controls**: Open the popup to toggle 5 modules independently:
  1. *Video & Player Ads*
  2. *Auto-skip & Mute*
  3. *Banner, Feed & Shorts Ads*
  4. *SponsorBlock Skipping*
  5. *Auto-confirm "Still Watching?"*
- **Undo SponsorBlock Skip**: When the player toast appears after skipping a segment, click **Hoàn tác** (Undo) to jump straight back to the segment start.
- **Whitelist a Channel**: While watching a video, Short, channel page, or YouTube Music track, open the popup and click **Bỏ qua kênh** (Whitelist channel).
- **Backup / Restore**: Use the **Xuất** (Export) and **Nhập** (Import) buttons in the popup footer.

## Project Structure

```text
block-ads-ytb/
├── manifest.json               # Manifest V3 extension configuration
├── background.js               # Service worker: DNR sync, serialized stats queue, SponsorBlock cache, shortcuts
├── popup.html / popup.css / popup.js     # Pro 3-tab popup UI + 7-day sparkline chart
├── options.html / options.css / options.js # Full-page SaaS Control Center, analytics & live diagnostics
├── shared/
│   └── i18n.js                           # Shared VI / EN localization & settings schema
├── content/
│   ├── page-interceptor.js     # MAIN world: ytInitial*, raw_player_response, fetch, XHR, sendBeacon
│   └── ad-blocker.js           # Isolated world: player watchdog, DOM/Shorts, SponsorBlock + Undo, idle-confirm
├── rules/
│   └── yt-ads.json             # Stealth 200 OK DNR redirect & network blocking rules
├── stubs/
│   ├── ad_status.js            # Local stub setting window.google_ad_status = 1
│   ├── noop.js                 # Local no-op JS stub preventing script.onerror bait triggers
│   └── empty.json              # Local empty JSON stub for DCLKSTAT / telemetry probes
├── styles/
│   └── hide-ads.css            # Reversible ad hiding (.yt-adshield-hidden), toast + Undo, SponsorBlock markers
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── README.md                   # Vietnamese documentation (Primary)
└── README.en.md                # English documentation
```

## Permissions and Privacy

| Permission | Purpose |
| :--- | :--- |
| `storage` | Stores settings, block counters, time saved, and whitelisted channels locally (`chrome.storage.local`). |
| `declarativeNetRequest` | Blocks ad network requests natively at the browser level. |
| `activeTab` | Reads the active YouTube tab URL/channel info only when you open the popup to reload or whitelist a channel. |

- **External Requests**: Only contacts `https://sponsor.ajay.app` (when **SponsorBlock** is enabled) with the public `videoID` to retrieve segment timestamps.
- **Zero Tracking**: No analytics, no browsing history collection, and no personal data transmission.

## Changelog

- **v3.0.0 Pro**: Commercial-grade 3-tab popup redesign + full-page **Control Center (`options.html`)**, **7-day analytics chart** &amp; category breakdown, instant **VI / EN** i18n switcher, live engine diagnostics, **6 customizable SponsorBlock categories**, **Auto HD** (`1080p`/`2K`/`4K`), **Hide Shorts shelves**, **Hide End-Screen cards**, and manual `@handle` whitelisting.
- **v2.0.0**: Mitigated artificial slow video loading and the *"Experiencing interruptions?"* (`#check_ad_blockers`) popup using local `200 OK` DNR stealth redirects (`stubs/ad_status.js`, `noop.js`, `empty.json`), proactive `window.google_ad_status = 1`, native `Function.prototype.toString` masking, interruption snackbar suppression, and single-pass combined DOM querying.
- **v1.9.0**: Blocked ads and Action Interstitial end-cards at the source on `/youtubei/v1/watch` (`multipart/mixed` streams) via an $O(1)$ uBlock-style `json-prune` on `JSON.parse` + `Response.prototype.json`, deleting `adPlacements`, `playerAds`, and `adSlots` (instead of leaving truthy `[]`) so `event.isTrusted`-gated interstitials never load.
- **v1.8.0**: Fixed `XMLHttpRequest` interceptor ordering (now cleans responses *before* YouTube's `onreadystatechange`/`addEventListener` runs on SPA navigation), added XSSI `)]}'` and `pbj=1` array handling, and added instant detection & auto-click for Ad Action Interstitial end-cards (*"Bỏ qua"* / *"Skip"*) via `querySelectorAll`, text fallback, and direct `.ytp-ad-module` observation.
- **v1.7.0**: Full code audit fixes (iframe/whitelist bug, multi-tab stats race condition, reversible CSS hiding); added SponsorBlock **Undo** toast button, Shorts SponsorBlock support, Shorts/YT Music channel detection, and *"Still Watching?"* auto-confirm.
- **v1.6.0**: Resolved black-screen video & player crash bugs (removed `<video>` visibility hiding, added MSE readiness/buffer checks, preserved `streamingData`/`playbackTracking`/`playerConfig`, throttled DOM observer).
- **v1.5.0**: Redesigned crisp gradient icons, expanded filtering, and added bilingual GitHub documentation.
- **v1.0.0 – v1.4.0**: Initial release, channel whitelist, SponsorBlock + progress bar markers, time-saved stats, and JSON backup/restore.

## Troubleshooting

- **Ads still appear right after installing or updating**: Click **Reload** on the **YT AdShield** card in `chrome://extensions`, then hard-refresh YouTube with **`Ctrl + F5`**.
- **Anti-adblock warning appears**: Make sure no other conflicting YouTube ad blockers are active simultaneously, then refresh the page.

## Contributing

Contributions, bug reports, and pull requests are welcome:

1. Fork this repository.
2. Create a feature branch (`git checkout -b feat/your-feature`).
3. Commit your changes and open a Pull Request.
