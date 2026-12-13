(() => {
  'use strict';

  if (window.__ytAdShieldContentLoaded) return;
  if (location.pathname.startsWith('/live_chat')) return;
  window.__ytAdShieldContentLoaded = true;

  const isTopFrame = window === window.top;

  let settings = {
    enabled: true,
    lang: 'vi',
    blockVideoAds: true,
    blockUiAds: true,
    autoSkipAds: true,
    skipSponsors: true,
    sponsorCategories: ['sponsor', 'selfpromo', 'interaction'],
    autoConfirmWatching: true,
    hideShortsShelf: false,
    hideEndCards: false,
    autoQuality: 'off',
    whitelistedChannels: []
  };

  let wasAdPlaying = false;
  let savedMuted = false;
  let savedPlaybackRate = 1;
  let lastSeekAt = 0;
  let adFastLoopId = null;

  let pendingCount = 0;
  let pendingSavedSeconds = 0;
  let pendingCategories = { video: 0, ui: 0, sponsor: 0, shorts: 0 };
  let flushTimer = null;
  let domCleanupTimer = null;
  let lastShortsSkipAt = 0;
  let lastIdleConfirmAt = 0;

  let currentVideoId = null;
  let sponsorSegments = [];
  let skippedSegmentKeys = new Set();
  let toastTimer = null;
  let qualityAppliedVideoId = null;

  let observedPlayerEl = null;
  let playerObserver = null;
  let observedAdModuleEl = null;
  let adModuleObserver = null;
  let lastSkipClickAt = 0;

  const SKIP_SELECTORS = [
    '.ytp-skip-ad-button',
    'button.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    'button.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    '.ytp-ad-skip-button-container button',
    '.ytp-ad-player-overlay-layout__skip-or-preview-container button',
    '.ytp-ad-action-interstitial button.ytp-skip-ad-button',
    '.ytp-ad-action-interstitial .ytp-ad-skip-button-slot button',
    '[id^="skip-button"] button',
    'button[id^="skip-button"]',
    '.ytp-ad-survey-answer-button',
    '.ytp-ad-overlay-close-button'
  ];

  const SKIP_TEXT_RE = /^(bỏ qua|skip(\s+ads?)?)\b/i;

  const AD_OVERLAY_SELECTOR =
    '.ytp-ad-player-overlay, .ytp-ad-player-overlay-layout, .ytp-ad-action-interstitial, .ytp-ad-action-interstitial-background-container, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-preview-container, .ytp-ad-text';

  const COMBINED_AD_SELECTOR = [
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
  ].join(', ');

  const INTERRUPTION_TOAST_SELECTOR =
    'yt-notification-action-renderer, tp-yt-paper-toast, snackbar-view-model';

  const INTERRUPTION_TEXT_RE = /(sự cố gián đoạn|experiencing interruptions|check_ad_blockers)/i;

  const IDLE_PAUSE_TEXT_RE =
    /(continue watching|still watching|video paused|vẫn đang xem|tiếp tục xem|video đã tạm dừng)/i;

  const TOAST_STRINGS = {
    vi: {
      adSkipped: 'Đã bỏ qua quảng cáo',
      resumed: 'Đã tự động tiếp tục phát',
      enabled: 'Đã bật bảo vệ',
      disabled: 'Đã tạm dừng bảo vệ',
      undo: 'Hoàn tác',
      sponsor: 'Đã bỏ qua đoạn tài trợ',
      selfpromo: 'Đã bỏ qua đoạn tự quảng bá',
      interaction: 'Đã bỏ qua nhắc nhở tương tác',
      intro: 'Đã bỏ qua đoạn mở đầu',
      outro: 'Đã bỏ qua đoạn kết thúc',
      filler: 'Đã bỏ qua đoạn ngoài lề'
    },
    en: {
      adSkipped: 'Ad skipped',
      resumed: 'Playback auto-resumed',
      enabled: 'Protection enabled',
      disabled: 'Protection paused',
      undo: 'Undo',
      sponsor: 'Skipped sponsor segment',
      selfpromo: 'Skipped self-promo',
      interaction: 'Skipped interaction reminder',
      intro: 'Skipped intro',
      outro: 'Skipped outro',
      filler: 'Skipped filler'
    }
  };

  const msg = (key) => {
    const dict = TOAST_STRINGS[settings.lang] || TOAST_STRINGS.vi;
    return dict[key] || TOAST_STRINGS.vi[key] || key;
  };

  const getChannelInfo = () => {
    let channelLink = null;

    if (location.hostname === 'music.youtube.com') {
      channelLink = document.querySelector('ytmusic-player-bar .byline a');
    } else if (location.pathname.startsWith('/shorts')) {
      channelLink =
        document.querySelector('ytd-reel-video-renderer[is-active] ytd-channel-name a') ||
        document.querySelector('ytd-reel-video-renderer[is-active] #channel-info a');
    } else {
      channelLink =
        document.querySelector('ytd-video-owner-renderer ytd-channel-name a') ||
        document.querySelector('#owner #channel-name a') ||
        document.querySelector('ytd-channel-name#channel-name a') ||
        document.querySelector('#channel-header #channel-name yt-formatted-string');
    }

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

  const setAttrIfChanged = (el, name, value) => {
    if (el.getAttribute(name) !== value) {
      el.setAttribute(name, value);
    }
  };

  const syncDomAttributes = () => {
    const root = document.documentElement;
    if (!root) return;
    const active = isEffectivelyEnabled();
    setAttrIfChanged(root, 'data-yt-adblock-enabled', active ? 'true' : 'false');
    setAttrIfChanged(root, 'data-yt-adblock-video', active && settings.blockVideoAds ? 'true' : 'false');
    setAttrIfChanged(root, 'data-yt-adblock-ui', active && settings.blockUiAds ? 'true' : 'false');
    setAttrIfChanged(root, 'data-yt-adblock-hide-shorts', active && settings.hideShortsShelf ? 'true' : 'false');
    setAttrIfChanged(root, 'data-yt-adblock-hide-endcards', active && settings.hideEndCards ? 'true' : 'false');
  };

  const showToast = (message, onUndo = null) => {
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

    toast.textContent = '';
    const label = document.createElement('span');
    label.textContent = `YT AdShield • ${message}`;
    toast.appendChild(label);

    if (typeof onUndo === 'function') {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'yt-adshield-undo-btn';
      undoBtn.textContent = msg('undo');
      undoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onUndo();
        toast.classList.remove('visible');
      });
      toast.appendChild(undoBtn);
    }

    toast.classList.add('visible');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, onUndo ? 4200 : 2400);
  };

  const reportBlocked = (count = 1, savedSeconds = 0, category = 'video') => {
    if (!isEffectivelyEnabled() || (count <= 0 && savedSeconds <= 0)) return;
    const safeCount = Math.max(0, count);
    pendingCount += safeCount;
    pendingSavedSeconds += Math.max(0, Math.round(savedSeconds));
    if (category in pendingCategories) {
      pendingCategories[category] += safeCount;
    }
    if (flushTimer) return;

    flushTimer = setTimeout(() => {
      const toSendCount = pendingCount;
      const toSendSaved = pendingSavedSeconds;
      const toSendCats = { ...pendingCategories };
      pendingCount = 0;
      pendingSavedSeconds = 0;
      pendingCategories = { video: 0, ui: 0, sponsor: 0, shorts: 0 };
      flushTimer = null;
      if (toSendCount > 0 || toSendSaved > 0) {
        chrome.runtime
          .sendMessage({
            type: 'AD_BLOCKED',
            count: toSendCount,
            savedSeconds: toSendSaved,
            categories: toSendCats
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
    if (location.pathname === '/watch') {
      return new URLSearchParams(location.search).get('v');
    }
    const shortsMatch = location.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,20})/);
    return shortsMatch ? shortsMatch[1] : null;
  };

  const applyPreferredQuality = () => {
    if (!isTopFrame || !isEffectivelyEnabled() || settings.autoQuality === 'off') return;
    if (location.pathname !== '/watch') return;
    const vid = getVideoId();
    if (!vid || vid === qualityAppliedVideoId) return;

    const player = document.getElementById('movie_player');
    if (!player || player.classList.contains('ad-showing')) return;

    qualityAppliedVideoId = vid;
    window.dispatchEvent(
      new CustomEvent('yt-adshield-set-quality', { detail: { quality: settings.autoQuality } })
    );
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
    if (!isTopFrame) return;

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
        videoId,
        categories: settings.sponsorCategories
      });
      if (currentVideoId === videoId && Array.isArray(res?.segments)) {
        sponsorSegments = mergeSegments(res.segments);
        renderProgressMarkers();
      }
    } catch {
      // Ignore network or extension context errors
    }
  };

  const getActiveVideoElement = () => {
    if (location.pathname.startsWith('/shorts')) {
      return document.querySelector('ytd-reel-video-renderer[is-active] video');
    }
    return document.querySelector('#movie_player video.html5-main-video');
  };

  const checkSponsorSegments = () => {
    if (!isTopFrame || !isEffectivelyEnabled() || !settings.skipSponsors || sponsorSegments.length === 0) {
      return;
    }

    const player = document.getElementById('movie_player');
    if (player?.classList.contains('ad-showing')) return;

    const video = getActiveVideoElement();
    if (!video || video.readyState < 2 || !Number.isFinite(video.currentTime)) return;

    if (
      location.pathname === '/watch' &&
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
        reportBlocked(1, Math.max(1, end - start), 'sponsor');
        showToast(msg(category || 'sponsor'), () => {
          video.currentTime = start;
          video.play().catch(() => {});
        });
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

  const isElementVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const triggerSkipClick = (btn) => {
    try {
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
      btn.click();
    } catch {
      try {
        btn.click();
      } catch {
        // Ignore click failures
      }
    }
  };

  const clickAllVisibleSkipButtons = (player) => {
    const scope = player || document;
    const now = Date.now();
    if (now - lastSkipClickAt < 200) return false;

    const candidates = new Set();
    for (const selector of SKIP_SELECTORS) {
      scope.querySelectorAll(selector).forEach((el) => candidates.add(el));
    }

    scope
      .querySelectorAll(
        '.ytp-ad-module button, .ytp-ad-module [role="button"], .ytp-ad-action-interstitial button, .ytp-ad-action-interstitial [role="button"], .ytp-ad-player-overlay-layout button'
      )
      .forEach((btn) => {
        const text = (btn.textContent || '').trim();
        if (text && SKIP_TEXT_RE.test(text)) {
          candidates.add(btn);
        }
      });

    let clicked = false;
    for (const btn of candidates) {
      if (isElementVisible(btn)) {
        triggerSkipClick(btn);
        clicked = true;
      }
    }

    if (clicked) {
      lastSkipClickAt = now;
    }
    return clicked;
  };

  const hasVisibleInterstitial = (player) => {
    if (!player) return false;
    const interstitial = player.querySelector(
      '.ytp-ad-action-interstitial, .ytp-ad-action-interstitial-background-container'
    );
    return isElementVisible(interstitial);
  };

  const isPlayerShowingAd = (player) => {
    if (!player) return false;
    if (hasVisibleInterstitial(player)) return true;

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

    const interstitialActive = hasVisibleInterstitial(player);
    const isAdShowing = isPlayerShowingAd(player);

    if (isAdShowing) {
      if (!wasAdPlaying) {
        if (video) {
          savedMuted = video.muted;
          savedPlaybackRate = video.playbackRate > 0 && video.playbackRate <= 2 ? video.playbackRate : 1;
        }
        wasAdPlaying = true;
        const estimatedAdSec =
          video && Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 180
            ? video.duration
            : 15;
        reportBlocked(1, estimatedAdSec, 'video');
        if (!interstitialActive) {
          showToast(msg('adSkipped'));
        }
      }

      if (adFastLoopId === null) {
        adFastLoopId = setInterval(handleVideoAds, 200);
      }

      const clickedSkip = clickAllVisibleSkipButtons(player);

      if (video && !interstitialActive) {
        video.muted = true;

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
      }
    } else if (wasAdPlaying) {
      restoreVideoState(video, true);
    } else if (video && video.style.visibility === 'hidden') {
      video.style.visibility = '';
    }
  };

  const handleShortsAds = () => {
    if (!isTopFrame || !isEffectivelyEnabled() || !settings.blockUiAds) return;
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
        reportBlocked(1, 10, 'shorts');
        const nextBtn = document.querySelector('#navigation-button-down button');
        if (nextBtn) {
          nextBtn.click();
        } else {
          activeReel.remove();
        }
      }
    }
  };

  const handleIdleConfirmDialog = () => {
    if (!isTopFrame || !isEffectivelyEnabled() || !settings.autoConfirmWatching) return;
    const now = Date.now();
    if (now - lastIdleConfirmAt < 1500) return;

    const ytMusicConfirm = document.querySelector('ytmusic-you-there-renderer button');
    if (ytMusicConfirm && ytMusicConfirm.offsetParent !== null) {
      lastIdleConfirmAt = now;
      ytMusicConfirm.click();
      showToast(msg('resumed'));
      return;
    }

    const confirmDialog = document.querySelector('ytd-popup-container yt-confirm-dialog-renderer');
    if (confirmDialog && confirmDialog.offsetParent !== null) {
      const text = confirmDialog.textContent || '';
      if (IDLE_PAUSE_TEXT_RE.test(text)) {
        const confirmBtn = confirmDialog.querySelector('#confirm-button button, #confirm-button');
        if (confirmBtn) {
          lastIdleConfirmAt = now;
          confirmBtn.click();
          showToast(msg('resumed'));
        }
      }
    }
  };

  const dismissInterruptionToast = () => {
    if (!isTopFrame || !isEffectivelyEnabled()) return;

    const toasts = document.querySelectorAll(INTERRUPTION_TOAST_SELECTOR);
    for (const toast of toasts) {
      if (toast.classList.contains('yt-adshield-interruption-hidden')) continue;
      const hasAdblockLink = Boolean(toast.querySelector('a[href*="check_ad_blockers"]'));
      const text = toast.textContent || '';
      if (hasAdblockLink || INTERRUPTION_TEXT_RE.test(text)) {
        toast.classList.add('yt-adshield-interruption-hidden');
        const parentToast = toast.closest('tp-yt-paper-toast');
        if (parentToast) {
          parentToast.classList.add('yt-adshield-interruption-hidden');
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
      reportBlocked(1, 0, 'ui');
    }
  };

  const removeDomAds = () => {
    if (!isEffectivelyEnabled() || !settings.blockUiAds) return;

    const nodes = document.querySelectorAll(COMBINED_AD_SELECTOR);
    for (const node of nodes) {
      if (!node.dataset.ytAdShieldHidden) {
        node.dataset.ytAdShieldHidden = '1';
        node.classList.add('yt-adshield-hidden');

        if (node.tagName === 'YTD-AD-SLOT-RENDERER') {
          const parentCard = node.closest('ytd-rich-item-renderer');
          if (parentCard && !parentCard.dataset.ytAdShieldHidden) {
            parentCard.dataset.ytAdShieldHidden = '1';
            parentCard.classList.add('yt-adshield-hidden');
          }
        }

        reportBlocked(1, 0, 'ui');
      }
    }
  };

  const attachPlayerObserver = () => {
    const player = document.getElementById('movie_player');
    if (!player) return;

    if (player !== observedPlayerEl) {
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
    }

    const adModule = player.querySelector('.ytp-ad-module');
    if (adModule && adModule !== observedAdModuleEl) {
      if (adModuleObserver) {
        adModuleObserver.disconnect();
      }
      observedAdModuleEl = adModule;
      adModuleObserver = new MutationObserver(() => {
        handleVideoAds();
      });
      adModuleObserver.observe(adModule, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class', 'hidden']
      });
    }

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
    handleIdleConfirmDialog();
    dismissInterruptionToast();
    dismissAntiAdblockDialog();
    removeDomAds();
    applyPreferredQuality();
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
    reportBlocked(count, 5, 'video');
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isTopFrame) return;

    if (message?.type === 'GET_CHANNEL_INFO') {
      sendResponse({ channel: getChannelInfo() });
      return false;
    }
    if (message?.type === 'ADSHIELD_TOGGLED') {
      showToast(message.enabled ? msg('enabled') : msg('disabled'));
      return false;
    }
  });

  const STORAGE_KEYS = {
    enabled: true,
    lang: 'vi',
    blockVideoAds: true,
    blockUiAds: true,
    autoSkipAds: true,
    skipSponsors: true,
    sponsorCategories: ['sponsor', 'selfpromo', 'interaction'],
    autoConfirmWatching: true,
    hideShortsShelf: false,
    hideEndCards: false,
    autoQuality: 'off',
    whitelistedChannels: []
  };

  chrome.storage.local.get(STORAGE_KEYS, (result) => {
    settings = { ...settings, ...result };
    syncDomAttributes();
    loadSponsorSegments(true);
    applyPreferredQuality();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    for (const key of Object.keys(STORAGE_KEYS)) {
      if (changes[key]) {
        settings[key] = changes[key].newValue;
      }
    }
    syncDomAttributes();
    if (
      changes.skipSponsors ||
      changes.sponsorCategories ||
      changes.enabled ||
      changes.whitelistedChannels
    ) {
      loadSponsorSegments(true);
    }
    if (changes.autoQuality) {
      qualityAppliedVideoId = null;
      applyPreferredQuality();
    }
    runDomCleanup();
  });

  window.addEventListener('yt-navigate-finish', () => {
    restoreVideoState();
    qualityAppliedVideoId = null;
    syncDomAttributes();
    attachPlayerObserver();
    loadSponsorSegments(true);
    setTimeout(runDomCleanup, 200);
  });

  const startObserver = () => {
    const target = document.body || document.documentElement;
    if (!target) return;

    const domObserver = new MutationObserver(() => {
      scheduleDomCleanup();
    });

    domObserver.observe(target, {
      childList: true,
      subtree: true
    });

    setInterval(() => {
      if (!observedPlayerEl?.isConnected || !observedAdModuleEl?.isConnected) {
        attachPlayerObserver();
      }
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
