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
    <img src="https://img.shields.io/badge/Version-1.7.0-10b981?style=for-the-badge" alt="Version 1.7.0" />
    <img src="https://img.shields.io/badge/Browser-Chrome%20%7C%20Edge%20%7C%20Brave-3b82f6?style=for-the-badge" alt="Chromium Browsers" />
  </p>
</div>

---

## Table of Contents

- [Overview](#-overview)
- [Multi-Layer Architecture](#-multi-layer-architecture)
- [Key Features](#-key-features)
- [Installation](#-installation)
- [Usage](#-usage)
- [Project Structure](#-project-structure)
- [Permissions &amp; Privacy](#-permissions--privacy)
- [Troubleshooting](#-troubleshooting)
- [Contributing](#-contributing)

---

## Overview

**YT AdShield** is an open-source, lightweight **Manifest V3** browser extension engineered to block video ads, feed/banner ads, Shorts ads, and anti-adblock enforcement dialogs across **YouTube** and **YouTube Music**. Beyond cosmetic CSS hiding, it intercepts ad payloads at the network and player data layers and integrates with **SponsorBlock** to automatically skip creator-read sponsored segments.

## Multi-Layer Architecture

```mermaid
flowchart LR
    A["YouTube Network Requests"] --> B["Layer 1: Declarative Net Request\n(rules/yt-ads.json)"]
    B -->|Block ad endpoints &amp; telemetry| X["Blocked"]
    B -->|Clean video data| C["Layer 2: MAIN World Interceptor\n(content/page-interceptor.js)"]
    C -->|Filter JSON.parse / Response / XHR / Beacon| D["Layer 3: Watchdog &amp; DOM\n(content/ad-blocker.js)"]
    D -->|Skip ads + Hide banners/Shorts| E["Clean Player"]
    F["SponsorBlock API\n(sponsor.ajay.app)"] -->|Segment timestamps| D
```

## Key Features

| Category | Details |
| :--- | :--- |
| **Network Blocking (DNR)** | Safely blocks third-party ad networks and ad telemetry (`doubleclick.net`, `googlesyndication.com`, `googleadservices.com`, `adservice.google.com`, `google.com/pagead/`, `/api/stats/ads`, `qoe/watchtime/delayplay?adformat=`) without breaking YouTube playback. |
| **`MAIN` World Interception** | Empties `adPlacements`, `playerAds`, `adSlots` and removes ad/enforcement items from `ytInitialPlayerResponse`, `ytInitialData`, `fetch` (`/youtubei/v1/player`, `ad_break`, `next`, `browse`, `search`), and `XMLHttpRequest` while preserving `streamingData`, `playbackTracking`, and `playerConfig`. |
| **Safe Player Watchdog** | Observes `#movie_player` directly (zero main-thread lag); prioritizes skip buttons, only seeks/fast-forwards once MSE buffer is ready (`readyState >= 2`), and reliably restores original audio/speed after ads end. |
| **UI, Shorts &amp; YT Music** | Hides feed/banner ads along with their parent grid containers (no blank gaps), auto-skips ad reels in YouTube Shorts, and hides promo banners on YouTube Music. |
| **Anti-Adblock Bypass** | Removes `ytd-enforcement-message-view-model` dialogs and resumes playback if YouTube pauses the video. |
| **SponsorBlock &amp; Undo Toast** | Skips `sponsor`, `selfpromo`, and `interaction` segments on both regular videos and YouTube Shorts, merges adjacent segments, renders progress bar markers, and includes a clickable **Undo** button on the player toast. |
| **Auto-Confirm "Still Watching?"** | Automatically confirms *"Video paused. Continue watching?"* dialogs on YouTube and YouTube Music so playlists keep playing uninterrupted. |
| **Channel Whitelist &amp; Backup** | Detects active channels across Videos, Channel pages, Shorts, and YouTube Music for one-click whitelisting; export/import settings via `yt-adshield-settings.json` with inline feedback. |
| **Stats &amp; Shortcut** | Tracks ads blocked today, total blocked, and estimated time saved; quick toggle via `Alt + Shift + A`. |

## Installation

1. Clone or download this repository:
   ```bash
   git clone https://github.com/vokhoi220808/block-ads-ytb.git
   ```
2. Open any Chromium-based browser (**Chrome**, **Edge**, **Brave**) and go to `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `block-ads-ytb` directory.
5. Open or reload YouTube / YouTube Music.

## Usage

- **Quick Toggle**: Click the YT AdShield toolbar icon or press **`Alt + Shift + A`**.
- **Granular Controls**: Open the popup to toggle *Video & Player Ads*, *Auto-skip & Mute*, *Banner/Feed/Shorts*, and *SponsorBlock* independently.
- **Whitelist a Channel**: While watching a video or visiting a channel, open the popup and click **Bỏ qua kênh** (Whitelist channel).
- **Backup / Restore**: Use the **Xuất** (Export) and **Nhập** (Import) buttons in the popup footer.

## Project Structure

```text
block-ads-ytb/
├── manifest.json               # Manifest V3 extension configuration
├── background.js               # Service worker: DNR sync, stats, SponsorBlock cache, shortcuts
├── popup.html                  # Popup UI markup
├── popup.css                   # Dark-mode popup styles
├── popup.js                    # Popup state, whitelist, JSON export/import
├── content/
│   ├── page-interceptor.js     # MAIN-world JSON.parse, Response, XHR, beacon, skipAd interceptor
│   └── ad-blocker.js           # Isolated-world player watchdog, DOM/Shorts, SponsorBlock, toast
├── rules/
│   └── yt-ads.json             # Declarative Net Request blocking rules
├── styles/
│   └── hide-ads.css            # Cosmetic ad hiding, toast & SponsorBlock marker styles
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── README.md                   # Vietnamese documentation (Primary)
└── README.en.md                # English documentation
```

## Permissions &amp; Privacy

| Permission | Purpose |
| :--- | :--- |
| `storage` | Stores settings, block counters, time saved, and whitelisted channels locally (`chrome.storage.local`). |
| `declarativeNetRequest` | Blocks ad network requests natively at the browser level. |
| `activeTab` | Reads the active YouTube tab URL/channel info only when you open the popup to reload or whitelist a channel. |

- **External Requests**: Only contacts `https://sponsor.ajay.app` (when **SponsorBlock** is enabled) with the public `videoID` to retrieve segment timestamps.
- **Zero Tracking**: No analytics, no browsing history collection, and no personal data transmission.

## Troubleshooting

- **Ads still appear right after installation**: Reload the open YouTube tab (or click **Reload** in `chrome://extensions`) so `page-interceptor.js` injects before page initialization.
- **Anti-adblock warning appears**: Make sure no other conflicting ad blockers are active on YouTube at the same time, then refresh the page.

## Contributing

Contributions, bug reports, and pull requests are welcome:

1. Fork the repository.
2. Create a feature branch (`git checkout -b feat/your-feature`).
3. Commit your changes and open a Pull Request.
