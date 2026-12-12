(() => {
  'use strict';

  if (window.__ytAdShieldMainLoaded) return;
  window.__ytAdShieldMainLoaded = true;

  const PLAYER_AD_KEYS = [
    'adPlacements',
    'playerAds',
    'adSlots',
    'adBreakHeartbeatParams',
    'adBreakParams',
    'adInfo'
  ];

  const UI_AD_RENDERER_KEYS = new Set([
    'adSlotRenderer',
    'promotedSparklesWebRenderer',
    'promotedSparklesTextSearchRenderer',
    'displayAdRenderer',
    'bannerPromoRenderer',
    'videoMastheadAdV3Renderer',
    'statementBannerRenderer',
    'inFeedAdLayoutRenderer',
    'actionCompanionAdRenderer',
    'companionAdRenderer',
    'enforcementMessageViewModel',
    'bkaEnforcementMessageViewModel'
  ]);

  const TARGET_API_RE = /\/youtubei\/v1\/(player|next|browse|search)/;

  const isVideoBlockingEnabled = () => {
    const root = document.documentElement;
    if (!root) return true;
    return (
      root.getAttribute('data-yt-adblock-enabled') !== 'false' &&
      root.getAttribute('data-yt-adblock-video') !== 'false'
    );
  };

  const isUiBlockingEnabled = () => {
    const root = document.documentElement;
    if (!root) return true;
    return (
      root.getAttribute('data-yt-adblock-enabled') !== 'false' &&
      root.getAttribute('data-yt-adblock-ui') !== 'false'
    );
  };

  const notifyBlocked = (count = 1) => {
    try {
      window.dispatchEvent(new CustomEvent('yt-adshield-blocked', { detail: { count } }));
    } catch {
      // Ignore dispatch errors in restricted contexts
    }
  };

  const hasEnforcementPayload = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    if ('enforcementMessageViewModel' in obj || 'bkaEnforcementMessageViewModel' in obj) {
      return true;
    }
    const popup = obj.openPopupAction?.popup || obj.showDialogCommand?.dialog;
    if (popup && typeof popup === 'object') {
      return Boolean(
        popup.enforcementMessageViewModel ||
          popup.bkaEnforcementMessageViewModel ||
          JSON.stringify(popup).includes('enforcementMessageViewModel')
      );
    }
    return false;
  };

  const stripPlayerAds = (data) => {
    if (!data || typeof data !== 'object') return false;
    let removed = false;

    for (const key of PLAYER_AD_KEYS) {
      if (key in data && data[key] !== undefined) {
        delete data[key];
        removed = true;
      }
    }

    if (data.playerConfig?.adConfig) {
      delete data.playerConfig.adConfig;
      removed = true;
    }

    if (data.streamingData && typeof data.streamingData === 'object') {
      if ('adBreakParams' in data.streamingData) {
        delete data.streamingData.adBreakParams;
        removed = true;
      }
    }

    if (data.playbackTracking && typeof data.playbackTracking === 'object') {
      for (const trackKey of ['ptrackingUrl', 'atrUrl']) {
        if (trackKey in data.playbackTracking) {
          delete data.playbackTracking[trackKey];
          removed = true;
        }
      }
    }

    if (data.auxiliaryUi?.messageRenderers?.bkaEnforcementMessageViewModel) {
      delete data.auxiliaryUi.messageRenderers.bkaEnforcementMessageViewModel;
      removed = true;
    }

    if (data.auxiliaryUi?.messageRenderers?.enforcementMessageViewModel) {
      delete data.auxiliaryUi.messageRenderers.enforcementMessageViewModel;
      removed = true;
    }

    if (data.playerResponse && typeof data.playerResponse === 'object') {
      if (stripPlayerAds(data.playerResponse)) removed = true;
    }

    if (Array.isArray(data.onResponseReceivedEndpoints)) {
      for (let i = data.onResponseReceivedEndpoints.length - 1; i >= 0; i--) {
        const endpoint = data.onResponseReceivedEndpoints[i];
        if (hasEnforcementPayload(endpoint)) {
          data.onResponseReceivedEndpoints.splice(i, 1);
          removed = true;
        } else if (endpoint && typeof endpoint === 'object' && stripPlayerAds(endpoint)) {
          removed = true;
        }
      }
    }

    return removed;
  };

  const stripUiAds = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 14) return 0;
    let removedCount = 0;

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        const item = node[i];
        if (!item || typeof item !== 'object') continue;

        let isAdItem = hasEnforcementPayload(item);
        if (!isAdItem) {
          for (const adKey of UI_AD_RENDERER_KEYS) {
            if (adKey in item) {
              isAdItem = true;
              break;
            }
          }
        }

        if (isAdItem) {
          node.splice(i, 1);
          removedCount++;
        } else {
          removedCount += stripUiAds(item, depth + 1);
        }
      }
      return removedCount;
    }

    for (const key of Object.keys(node)) {
      if (UI_AD_RENDERER_KEYS.has(key)) {
        delete node[key];
        removedCount++;
      } else if (typeof node[key] === 'object' && node[key] !== null) {
        removedCount += stripUiAds(node[key], depth + 1);
      }
    }

    return removedCount;
  };

  const cleanPayload = (data) => {
    let blocked = 0;
    if (isVideoBlockingEnabled() && stripPlayerAds(data)) {
      blocked++;
    }
    if (isUiBlockingEnabled()) {
      blocked += stripUiAds(data);
    }
    if (blocked > 0) {
      notifyBlocked(blocked);
      return true;
    }
    return false;
  };

  const hookInitialGlobal = (propName) => {
    let cached = window[propName];
    if (cached && typeof cached === 'object') {
      cleanPayload(cached);
    }
    try {
      Object.defineProperty(window, propName, {
        configurable: true,
        enumerable: true,
        get() {
          return cached;
        },
        set(value) {
          if (value && typeof value === 'object') {
            cleanPayload(value);
          }
          cached = value;
        }
      });
    } catch {
      // Ignore if already non-configurable
    }
  };

  hookInitialGlobal('ytInitialPlayerResponse');
  hookInitialGlobal('ytInitialData');

  // Hook JSON.parse with an O(1) top-level key check for embedded/dynamic ad payloads
  const origJsonParse = JSON.parse;
  JSON.parse = function (...args) {
    const result = origJsonParse.apply(this, args);
    if (
      result &&
      typeof result === 'object' &&
      (isVideoBlockingEnabled() || isUiBlockingEnabled())
    ) {
      if (
        'adPlacements' in result ||
        'playerAds' in result ||
        'adSlots' in result ||
        'adBreakHeartbeatParams' in result ||
        'adSlotRenderer' in result ||
        'playerResponse' in result ||
        'auxiliaryUi' in result ||
        'onResponseReceivedEndpoints' in result
      ) {
        try {
          cleanPayload(result);
        } catch {
          // Ignore cleaning errors on frozen objects
        }
      }
    }
    return result;
  };

  // Block ad-telemetry beacons silently
  const AD_BEACON_RE =
    /(\/pagead\/|\/api\/stats\/ads|\/ptracking|\/api\/stats\/atr|doubleclick\.net|googlesyndication\.com|googleadservices\.com)/i;
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const origSendBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (
        (isVideoBlockingEnabled() || isUiBlockingEnabled()) &&
        typeof url === 'string' &&
        AD_BEACON_RE.test(url)
      ) {
        return true;
      }
      return origSendBeacon(url, data);
    };
  }

  // Allow isolated-world ad-blocker to invoke player ad-skip APIs if an ad stalls
  window.addEventListener('yt-adshield-force-skip', () => {
    if (!isVideoBlockingEnabled()) return;
    try {
      const player = document.getElementById('movie_player');
      if (player && player.classList.contains('ad-showing')) {
        if (typeof player.skipAd === 'function') player.skipAd();
        if (typeof player.finishAd === 'function') player.finishAd();
      }
    } catch {
      // Ignore internal player errors
    }
  });

  // Hook Response.prototype.json and Response.prototype.text for /youtubei/v1/ APIs
  const origRespJson = Response.prototype.json;
  const origRespText = Response.prototype.text;

  Response.prototype.json = async function () {
    const data = await origRespJson.call(this);
    if (
      (isVideoBlockingEnabled() || isUiBlockingEnabled()) &&
      this.url &&
      TARGET_API_RE.test(this.url)
    ) {
      try {
        cleanPayload(data);
      } catch {
        // Ignore cleaning errors
      }
    }
    return data;
  };

  Response.prototype.text = async function () {
    const rawText = await origRespText.call(this);
    if (
      (isVideoBlockingEnabled() || isUiBlockingEnabled()) &&
      this.url &&
      TARGET_API_RE.test(this.url) &&
      rawText &&
      rawText.startsWith('{')
    ) {
      try {
        const parsed = JSON.parse(rawText);
        if (cleanPayload(parsed)) {
          return JSON.stringify(parsed);
        }
      } catch {
        // Return raw text if not valid JSON
      }
    }
    return rawText;
  };

  // Hook XMLHttpRequest for legacy player/next API calls
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ytAdShieldUrl = typeof url === 'string' ? url : String(url || '');
    return originalOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    if (
      (isVideoBlockingEnabled() || isUiBlockingEnabled()) &&
      this.__ytAdShieldUrl &&
      TARGET_API_RE.test(this.__ytAdShieldUrl)
    ) {
      this.addEventListener('readystatechange', function () {
        if (this.readyState !== 4 || this.status !== 200) return;
        if (this.responseType && this.responseType !== 'text' && this.responseType !== 'json') {
          return;
        }

        try {
          const raw = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
          if (cleanPayload(raw)) {
            const cleanedText = JSON.stringify(raw);
            Object.defineProperty(this, 'responseText', {
              configurable: true,
              get: () => cleanedText
            });
            Object.defineProperty(this, 'response', {
              configurable: true,
              get: () => (this.responseType === 'json' ? raw : cleanedText)
            });
          }
        } catch {
          // Ignore non-JSON payloads
        }
      });
    }
    return originalSend.apply(this, args);
  };
})();
