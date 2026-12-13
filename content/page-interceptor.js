(() => {
  'use strict';

  if (window.__ytAdShieldMainLoaded) return;
  window.__ytAdShieldMainLoaded = true;

  const PLAYER_ARRAY_AD_KEYS = ['adPlacements', 'playerAds', 'adSlots'];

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

  const PLAYER_API_RE = /\/youtubei\/v1\/player(?:\/ad_break)?(?:\?|$)/;
  const UI_API_RE = /\/youtubei\/v1\/(next|browse|search)(?:\?|$)/;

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
      // Ignore dispatch errors
    }
  };

  const isEnforcementAction = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    if ('enforcementMessageViewModel' in obj || 'bkaEnforcementMessageViewModel' in obj) {
      return true;
    }
    const popup = obj.openPopupAction?.popup || obj.showDialogCommand?.dialog;
    if (popup && typeof popup === 'object') {
      if (popup.enforcementMessageViewModel || popup.bkaEnforcementMessageViewModel) {
        return true;
      }
      const modal =
        popup.confirmDialogRenderer ||
        popup.notificationActionRenderer ||
        popup.dialogViewModel;
      if (modal && typeof modal === 'object') {
        if ('enforcementMessageViewModel' in modal || 'bkaEnforcementMessageViewModel' in modal) {
          return true;
        }
      }
    }
    return false;
  };

  const isAdArrayItem = (item) => {
    if (!item || typeof item !== 'object') return false;
    if (isEnforcementAction(item)) return true;

    for (const adKey of UI_AD_RENDERER_KEYS) {
      if (adKey in item) return true;
    }

    // Check richItemRenderer wrapping an adSlotRenderer so we remove the whole card cleanly
    const richContent = item.richItemRenderer?.content;
    if (richContent && typeof richContent === 'object') {
      for (const adKey of UI_AD_RENDERER_KEYS) {
        if (adKey in richContent) return true;
      }
    }

    return false;
  };

  // Safe player response cleaner: preserves required structures (streamingData, playbackTracking, playerConfig)
  const stripPlayerAds = (data) => {
    if (!data || typeof data !== 'object') return false;
    let removed = false;

    for (const key of PLAYER_ARRAY_AD_KEYS) {
      if (Array.isArray(data[key]) && data[key].length > 0) {
        data[key] = [];
        removed = true;
      }
    }

    if (data.auxiliaryUi?.messageRenderers) {
      const mr = data.auxiliaryUi.messageRenderers;
      if ('bkaEnforcementMessageViewModel' in mr) {
        delete mr.bkaEnforcementMessageViewModel;
        removed = true;
      }
      if ('enforcementMessageViewModel' in mr) {
        delete mr.enforcementMessageViewModel;
        removed = true;
      }
    }

    if (data.playerResponse && typeof data.playerResponse === 'object') {
      if (stripPlayerAds(data.playerResponse)) removed = true;
    }

    if (Array.isArray(data.onResponseReceivedEndpoints)) {
      for (let i = data.onResponseReceivedEndpoints.length - 1; i >= 0; i--) {
        const endpoint = data.onResponseReceivedEndpoints[i];
        if (isEnforcementAction(endpoint)) {
          data.onResponseReceivedEndpoints.splice(i, 1);
          removed = true;
        }
      }
    }

    return removed;
  };

  // Safe UI cleaner: only splices ad entries from arrays; never leaves broken empty wrapper objects
  const stripUiAds = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return 0;
    let removedCount = 0;

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        const item = node[i];
        if (isAdArrayItem(item)) {
          node.splice(i, 1);
          removedCount++;
        } else if (item && typeof item === 'object') {
          removedCount += stripUiAds(item, depth + 1);
        }
      }
      return removedCount;
    }

    for (const key of Object.keys(node)) {
      const val = node[key];
      if (!val || typeof val !== 'object') continue;
      if (key === 'streamingData' || key === 'playbackTracking' || key === 'playerConfig') {
        continue;
      }
      removedCount += stripUiAds(val, depth + 1);
    }

    return removedCount;
  };

  const cleanPlayerPayload = (data) => {
    if (!isVideoBlockingEnabled()) return false;
    if (stripPlayerAds(data)) {
      notifyBlocked(1);
      return true;
    }
    return false;
  };

  const cleanUiPayload = (data) => {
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

  const hookInitialGlobal = (propName, cleaner) => {
    let cached = window[propName];
    if (cached && typeof cached === 'object') {
      try {
        cleaner(cached);
      } catch {
        // Ignore
      }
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
            try {
              cleaner(value);
            } catch {
              // Ignore
            }
          }
          cached = value;
        }
      });
    } catch {
      // Ignore if already non-configurable
    }
  };

  hookInitialGlobal('ytInitialPlayerResponse', cleanPlayerPayload);
  hookInitialGlobal('ytInitialData', cleanUiPayload);

  // Clean embedded raw_player_response if ytplayer was already bootstrapped
  try {
    const rawResp = window.ytplayer?.config?.args?.raw_player_response;
    if (rawResp && typeof rawResp === 'object') {
      cleanPlayerPayload(rawResp);
    }
  } catch {
    // Ignore
  }

  // Intercept window.fetch cleanly for player, ad_break, next, browse, and search APIs
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    if (!response || !response.ok) return response;

    const url = response.url || (typeof args[0] === 'string' ? args[0] : args[0]?.url || '');
    const isPlayer = PLAYER_API_RE.test(url);
    const isUi = !isPlayer && UI_API_RE.test(url);
    if (!isPlayer && !isUi) return response;

    if (isPlayer && !isVideoBlockingEnabled()) return response;
    if (isUi && !isUiBlockingEnabled() && !isVideoBlockingEnabled()) return response;

    try {
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return response;

      const clone = response.clone();
      const json = await clone.json();
      const changed = isPlayer ? cleanPlayerPayload(json) : cleanUiPayload(json);

      if (changed) {
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        const cleanedResp = new Response(JSON.stringify(json), {
          status: response.status,
          statusText: response.statusText,
          headers
        });
        try {
          Object.defineProperty(cleanedResp, 'url', { value: response.url });
        } catch {
          // Ignore if non-configurable
        }
        return cleanedResp;
      }
    } catch {
      // Fall back to untouched original response on any error
    }

    return response;
  };

  // Intercept XMLHttpRequest for legacy player/UI calls
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ytAdShieldUrl = typeof url === 'string' ? url : String(url || '');
    return originalOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    const url = this.__ytAdShieldUrl || '';
    const isPlayer = PLAYER_API_RE.test(url);
    const isUi = !isPlayer && UI_API_RE.test(url);

    if ((isPlayer && isVideoBlockingEnabled()) || (isUi && isUiBlockingEnabled())) {
      this.__ytAdShieldHandled = false;
      this.addEventListener('readystatechange', function () {
        if (this.__ytAdShieldHandled || this.readyState !== 4 || this.status !== 200) return;
        if (this.responseType && this.responseType !== 'text' && this.responseType !== 'json') {
          return;
        }
        this.__ytAdShieldHandled = true;

        try {
          const raw = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
          const changed = isPlayer ? cleanPlayerPayload(raw) : cleanUiPayload(raw);
          if (changed) {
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
          // Ignore non-JSON responses
        }
      });
    }
    return originalSend.apply(this, args);
  };

  // Silently drop ad-only telemetry beacons (never touches playback beacons)
  const AD_BEACON_RE =
    /(\/api\/stats\/ads|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.com)/i;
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
})();
