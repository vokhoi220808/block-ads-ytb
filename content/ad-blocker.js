(() => {
  'use strict';

  if (window.__ytAdShieldContentLoaded) return;
  window.__ytAdShieldContentLoaded = true;

  let settings = {
    enabled: true,
    blockVideoAds: true,
    blockUiAds: true,
    autoSkipAds: true,
    skipSponsors: true,
    whitelistedChannels: []
  };

  let wasAdPlaying = false;
  let savedMuted = false;
  let savedPlaybackRate = 1;
  let lastSeekAt = 0;
  let adFastLoopId = null;

  let pendingCount = 0;
  let pendingSavedSeconds = 0;
  let flushTimer = null;
  let domCleanupTimer = null;
  let lastShortsSkipAt = 0;

  let currentVideoId = null;
  let sponsorSegments = [];
  let skippedSegmentKeys = new Set();
  let toastTimer = null;

  let observedPlayerEl = null;
  let playerObserver = null;

  const SKIP_SELECTORS = [
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-skip-ad-button',
    'button.ytp-ad-skip-button-modern',
    '[id^="skip-button"] button',
    '.ytp-ad-survey-answer-button',
    '.ytp-ad-overlay-close-button'
  ];

  const AD_OVERLAY_SELECTOR =
    '.ytp-ad-player-overlay, .ytp-ad-player-overlay-layout, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-preview-container, .ytp-ad-text';

  const AD_ELEMENT_SELECTORS = [
    'ytd-ad-slot-renderer',
    'ytd-banner-promo-renderer',
    'ytd-video-masthead-ad-v3-renderer',
    'ytd-in-feed-ad-layout-renderer',
    'ytd-promoted-sparkles-web-renderer',
    'ytd-display-ad-renderer',
    'ytd-companion-slot-renderer',
    'ytd-action-companion-ad-renderer',
    'ytd-promoted-video-renderer',
    'ytmusic-mealbar-promo-renderer',
    'ytmusic-statement-banner-renderer',
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]',
    '#masthead-ad',
    '#player-ads'
  ];

  const CATEGORY_LABELS = {
    sponsor: 'Đã bỏ qua đoạn tài trợ',
    selfpromo: 'Đã bỏ qua đoạn tự quảng bá',
    interaction: 'Đã bỏ qua nhắc nhở tương tác'
  };

  const getChannelInfo = () => {
    const channelLink =
      document.querySelector('ytd-video-owner-renderer ytd-channel-name a') ||
      document.querySelector('#owner #channel-name a') ||
      document.querySelector('ytd-channel-name#channel-name a') ||
      document.querySelector('#channel-header #channel-name yt-formatted-string');

    const name = channelLink?.textContent?.trim() || '';
    const href = channelLink?.getAttribute?.('href') || '';
    const handleMatch = href.match(/\/(@[^/?#]+|channel\/[^/?#]+|c\/[^/?#]+)/);
    const id = handleMatch ? handleMatch[1] : name;

    if (!name && !id) return null;
    return { id: id || name, name: name || id };
  };

  const isCurrentChannelWhitelisted = () => {
    if (!Array.isArray(settings.whitelistedChannels) || settings.whitelistedChannels.length === 0) {
      return false;
    }
    const info = getChannelInfo();
    if (!info) return false;
    return settings.whitelistedChannels.some(
      (ch) => ch.id === info.id || (ch.name && ch.name === info.name)
    );
  };

  const isEffectivelyEnabled = () => {
    return settings.enabled && !isCurrentChannelWhitelisted();
  };

  const syncDomAttributes = () => {
    const root = document.documentElement;
    if (!root) return;
    const active = isEffectivelyEnabled();
    const nextEnabled = active ? 'true' : 'false';
    const nextVideo = active && settings.blockVideoAds ? 'true' : 'false';
    const nextUi = active && settings.blockUiAds ? 'true' : 'false';

    if (root.getAttribute('data-yt-adblock-enabled') !== nextEnabled) {
      root.setAttribute('data-yt-adblock-enabled', nextEnabled);
    }
    if (root.getAttribute('data-yt-adblock-video') !== nextVideo) {
      root.setAttribute('data-yt-adblock-video', nextVideo);
    }
    if (root.getAttribute('data-yt-adblock-ui') !== nextUi) {
      root.setAttribute('data-yt-adblock-ui', nextUi);
    }
  };

  const showToast = (message) => {
    const host = document.getElementById('movie_player') || document.body;
    if (!host) return;

    let toast = document.getElementById('yt-adshield-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'yt-adshield-toast';
      host.appendChild(toast);
    } else if (toast.parentElement !== host) {
      host.appendChild(toast);
    }

    toast.textContent = `YT AdShield • ${message}`;
    toast.classList.add('visible');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, 2400);
  };

  const reportBlocked = (count = 1, savedSeconds = 0) => {
    if (!isEffectivelyEnabled() || (count <= 0 && savedSeconds <= 0)) return;
    pendingCount += Math.max(0, count);
    pendingSavedSeconds += Math.max(0, Math.round(savedSeconds));
    if (flushTimer) return;

    flushTimer = setTimeout(() => {
      const toSendCount = pendingCount;
      const toSendSaved = pendingSavedSeconds;
      pendingCount = 0;
      pendingSavedSeconds = 0;
      flushTimer = null;
      if (toSendCount > 0 || toSendSaved > 0) {
        chrome.runtime
          .sendMessage({
            type: 'AD_BLOCKED',
            count: toSendCount,
            savedSeconds: toSendSaved
          })
          .catch(() => {});
      }
    }, 300);
  };

  const mergeSegments = (raw) => {
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const sorted = raw
      .filter((s) => Array.isArray(s) && s.length >= 2 && s[1] > s[0])
      .sort((a, b) => a[0] - b[0]);

    const merged = [];
    for (const seg of sorted) {
      const prev = merged[merged.length - 1];
      if (prev && seg[0] <= prev[1] + 1.0) {
        prev[1] = Math.max(prev[1], seg[1]);
      } else {
        merged.push([seg[0], seg[1], seg[2] || 'sponsor']);
      }
    }
    return merged;
  };

  const getVideoId = () => {
    if (location.pathname !== '/watch') return null;
    return new URLSearchParams(location.search).get('v');
  };

  const clearProgressMarkers = () => {
    document.querySelectorAll('.yt-adshield-marker').forEach((el) => el.remove());
  };

  const renderProgressMarkers = () => {
    clearProgressMarkers();
    if (!isEffectivelyEnabled() || !settings.skipSponsors || sponsorSegments.length === 0) {
      return;
    }

    const progressList = document.querySelector('#movie_player .ytp-progress-list');
    const video = document.querySelector('#movie_player video.html5-main-video');
    if (!progressList || !video || !Number.isFinite(video.duration) || video.duration <= 0) {
      return;
    }

    const duration = video.duration;
    for (const [start, end, category] of sponsorSegments) {
      const clampedStart = Math.max(0, Math.min(start, duration));
      const clampedEnd = Math.max(clampedStart, Math.min(end, duration));
      const leftPct = (clampedStart / duration) * 100;
      const widthPct = ((clampedEnd - clampedStart) / duration) * 100;
      if (widthPct <= 0) continue;

      const marker = document.createElement('div');
      marker.className = `yt-adshield-marker cat-${category || 'sponsor'}`;
      marker.style.left = `${leftPct.toFixed(3)}%`;
      marker.style.width = `${Math.max(widthPct, 0.35).toFixed(3)}%`;
      progressList.appendChild(marker);
    }
  };

  const loadSponsorSegments = async (force = false) => {
    const videoId = getVideoId();
    if (!videoId) {
      currentVideoId = null;
      sponsorSegments = [];
      skippedSegmentKeys.clear();
      clearProgressMarkers();
      return;
    }

    if (!force && videoId === currentVideoId) return;
    currentVideoId = videoId;
    sponsorSegments = [];
    skippedSegmentKeys.clear();
    clearProgressMarkers();

    if (!isEffectivelyEnabled() || !settings.skipSponsors) return;

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'FETCH_SPONSOR_SEGMENTS',
        videoId
      });
      if (currentVideoId === videoId && Array.isArray(res?.segments)) {
        sponsorSegments = mergeSegments(res.segments);
        renderProgressMarkers();
      }
    } catch {
      // Ignore network or extension context errors
    }
  };

  const checkSponsorSegments = () => {
    if (!isEffectivelyEnabled() || !settings.skipSponsors || sponsorSegments.length === 0) {
      return;
    }

    const player = document.getElementById('movie_player');
    if (!player || player.classList.contains('ad-showing')) return;

    const video = player.querySelector('video.html5-main-video');
    if (!video || video.readyState < 2 || !Number.isFinite(video.currentTime)) return;

    if (
      Number.isFinite(video.duration) &&
      video.duration > 0 &&
      !document.querySelector('.yt-adshield-marker')
    ) {
      renderProgressMarkers();
    }

    const now = video.currentTime;
    for (const [start, end, category] of sponsorSegments) {
      const key = `${start}-${end}`;
      if (now >= start && now < end - 0.5 && !skippedSegmentKeys.has(key)) {
        skippedSegmentKeys.add(key);
        video.currentTime = end;
        reportBlocked(1, Math.max(1, end - start));
        showToast(CATEGORY_LABELS[category] || 'Đã bỏ qua đoạn tài trợ');
        break;
      }
    }
  };

  const stopAdFastLoop = () => {
    if (adFastLoopId !== null) {
      clearInterval(adFastLoopId);
      adFastLoopId = null;
    }
  };

  const restoreVideoState = (video, resumeIfStuck = false) => {
    stopAdFastLoop();
    const targetVideo = video || document.querySelector('#movie_player video.html5-main-video');
    const wasActive = wasAdPlaying;
    wasAdPlaying = false;

    if (targetVideo) {
      if (wasActive) {
        targetVideo.muted = savedMuted;
        targetVideo.playbackRate = savedPlaybackRate > 0 && savedPlaybackRate <= 2 ? savedPlaybackRate : 1;
        if (resumeIfStuck && targetVideo.paused && !targetVideo.ended && targetVideo.currentTime < 2) {
          targetVideo.play().catch(() => {});
        }
      }
      if (targetVideo.style.visibility) {
        targetVideo.style.visibility = '';
      }
      if (targetVideo.style.opacity) {
        targetVideo.style.opacity = '';
      }
    }
  };

  const isPlayerShowingAd = (player) => {
    if (!player) return false;
    const hasAdClass =
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting');
    if (!hasAdClass) return false;

    const adModule = player.querySelector('.ytp-ad-module');
    return Boolean(
      player.querySelector(AD_OVERLAY_SELECTOR) ||
        (adModule && adModule.childElementCount > 0)
    );
  };

  const handleVideoAds = () => {
    const player = document.getElementById('movie_player');
    const video = player?.querySelector('video.html5-main-video');

    if (!isEffectivelyEnabled() || !settings.autoSkipAds) {
      restoreVideoState(video);
      return;
    }

    const isAdShowing = isPlayerShowingAd(player);

    if (isAdShowing && video) {
      if (!wasAdPlaying) {
        savedMuted = video.muted;
        savedPlaybackRate = video.playbackRate > 0 && video.playbackRate <= 2 ? video.playbackRate : 1;
        wasAdPlaying = true;
        const estimatedAdSec =
          Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 180
            ? video.duration
            : 15;
        reportBlocked(1, estimatedAdSec);
        showToast('Đã bỏ qua quảng cáo');
      }

      if (adFastLoopId === null) {
        adFastLoopId = setInterval(handleVideoAds, 200);
      }

      video.muted = true;

      // Click skip buttons first (cleanest path for YouTube's player state machine)
      let clickedSkip = false;
      for (const selector of SKIP_SELECTORS) {
        const btn = document.querySelector(selector);
        if (btn && btn.offsetParent !== null) {
          btn.click();
          clickedSkip = true;
        }
      }

      // Only fast-forward/seek once media metadata & buffer are ready (prevents MSE black-screen stalls)
      if (
        !clickedSkip &&
        video.readyState >= 2 &&
        video.buffered.length > 0 &&
        Number.isFinite(video.duration) &&
        video.duration > 0.5 &&
        video.duration < 600
      ) {
        if (video.playbackRate < 8) {
          video.playbackRate = 8;
        }
        const now = Date.now();
        if (now - lastSeekAt > 600 && video.currentTime < video.duration - 0.2) {
          lastSeekAt = now;
          try {
            video.currentTime = Math.max(0, video.duration - 0.1);
          } catch {
            // Ignore seek errors during stream switch
          }
        }
      }
    } else if (wasAdPlaying) {
      restoreVideoState(video, true);
    } else if (video && video.style.visibility === 'hidden') {
      video.style.visibility = '';
    }
  };

  const handleShortsAds = () => {
    if (!isEffectivelyEnabled() || !settings.blockUiAds) return;
    if (!location.pathname.startsWith('/shorts')) return;

    const activeReel = document.querySelector('ytd-reel-video-renderer[is-active]');
    if (!activeReel) return;

    const hasAd =
      activeReel.querySelector('ytd-ad-slot-renderer') ||
      activeReel.querySelector('.ytd-ad-slot-renderer');

    if (hasAd) {
      const now = Date.now();
      if (now - lastShortsSkipAt > 700) {
        lastShortsSkipAt = now;
        reportBlocked(1, 10);
        const nextBtn = document.querySelector('#navigation-button-down button');
        if (nextBtn) {
          nextBtn.click();
        } else {
          activeReel.remove();
        }
      }
    }
  };

  const dismissAntiAdblockDialog = () => {
    if (!isEffectivelyEnabled()) return;

    const enforcement = document.querySelector('ytd-enforcement-message-view-model');
    if (enforcement) {
      const dialog = enforcement.closest('tp-yt-paper-dialog');
      if (dialog) {
        dialog.remove();
      } else {
        enforcement.remove();
      }
      const backdrop = document.querySelector('tp-yt-iron-overlay-backdrop');
      if (backdrop) backdrop.remove();

      const video = document.querySelector('#movie_player video.html5-main-video');
      if (video && video.paused) {
        video.play().catch(() => {});
      }
      reportBlocked(1, 0);
    }
  };

  const removeDomAds = () => {
    if (!isEffectivelyEnabled() || !settings.blockUiAds) return;

    for (const selector of AD_ELEMENT_SELECTORS) {
      const nodes = document.querySelectorAll(selector);
      for (const node of nodes) {
        if (!node.dataset.ytAdShieldHidden) {
          node.dataset.ytAdShieldHidden = '1';
          node.style.setProperty('display', 'none', 'important');

          // Only collapse a single rich-item card wrapping an ad slot (never collapse full shelves)
          if (node.tagName === 'YTD-AD-SLOT-RENDERER') {
            const parentCard = node.closest('ytd-rich-item-renderer');
            if (parentCard && !parentCard.dataset.ytAdShieldHidden) {
              parentCard.dataset.ytAdShieldHidden = '1';
              parentCard.style.setProperty('display', 'none', 'important');
            }
          }

          reportBlocked(1, 0);
        }
      }
    }
  };

  const attachPlayerObserver = () => {
    const player = document.getElementById('movie_player');
    if (!player || player === observedPlayerEl) return;

    if (playerObserver) {
      playerObserver.disconnect();
    }
    observedPlayerEl = player;
    playerObserver = new MutationObserver(() => {
      handleVideoAds();
    });
    playerObserver.observe(player, {
      attributes: true,
      attributeFilter: ['class']
    });
    handleVideoAds();
  };

  const runDomCleanup = () => {
    syncDomAttributes();
    attachPlayerObserver();
    if (!isEffectivelyEnabled()) {
      restoreVideoState();
      return;
    }
    handleVideoAds();
    handleShortsAds();
    dismissAntiAdblockDialog();
    removeDomAds();
  };

  const scheduleDomCleanup = () => {
    if (domCleanupTimer !== null) return;
    domCleanupTimer = setTimeout(() => {
      domCleanupTimer = null;
      runDomCleanup();
    }, 250);
  };

  window.addEventListener('yt-adshield-blocked', (event) => {
    const count = event?.detail?.count || 1;
    reportBlocked(count, 5);
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'GET_CHANNEL_INFO') {
      sendResponse({ channel: getChannelInfo() });
      return false;
    }
    if (message?.type === 'ADSHIELD_TOGGLED') {
      showToast(message.enabled ? 'Đã bật chặn quảng cáo' : 'Đã tạm dừng chặn quảng cáo');
      return false;
    }
  });

  chrome.storage.local.get(
    {
      enabled: true,
      blockVideoAds: true,
      blockUiAds: true,
      autoSkipAds: true,
      skipSponsors: true,
      whitelistedChannels: []
    },
    (result) => {
      settings = { ...settings, ...result };
      syncDomAttributes();
      loadSponsorSegments(true);
    }
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    for (const key of [
      'enabled',
      'blockVideoAds',
      'blockUiAds',
      'autoSkipAds',
      'skipSponsors',
      'whitelistedChannels'
    ]) {
      if (changes[key]) {
        settings[key] = changes[key].newValue;
      }
    }
    syncDomAttributes();
    if (changes.skipSponsors || changes.enabled || changes.whitelistedChannels) {
      loadSponsorSegments(true);
    }
    runDomCleanup();
  });

  window.addEventListener('yt-navigate-finish', () => {
    restoreVideoState();
    syncDomAttributes();
    attachPlayerObserver();
    loadSponsorSegments(true);
    setTimeout(runDomCleanup, 200);
  });

  const startObserver = () => {
    const target = document.body || document.documentElement;
    if (!target) return;

    // Observe childList only on body (throttled) to avoid 60fps main-thread lag on class ticks
    const domObserver = new MutationObserver(() => {
      scheduleDomCleanup();
    });

    domObserver.observe(target, {
      childList: true,
      subtree: true
    });

    setInterval(() => {
      attachPlayerObserver();
      if (sponsorSegments.length > 0) {
        checkSponsorSegments();
      }
    }, 500);

    loadSponsorSegments(true);
    runDomCleanup();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }
})();
