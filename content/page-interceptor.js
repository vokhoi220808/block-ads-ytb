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

  const PLAYER_API_RE =
    /(\/youtubei\/v1\/(player(?:\/ad_break)?|reel\/reel_item_watch)(?:\?|$)|\/watch\?.*pbj=1)/;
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

  const parseYouTubeJson = (text) => {
    if (!text || typeof text !== 'string') return null;
    let prefix = '';
    let body = text;
    if (body.startsWith(")]}'")) {
      const nl = body.indexOf('\n');
      if (nl !== -1) {
        prefix = body.slice(0, nl + 1);
        body = body.slice(nl + 1);
      }
    }
    const trimmed = body.trimStart();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
    try {
      return { prefix, data: JSON.parse(body) };
    } catch {
      return null;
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

    const richContent = item.richItemRenderer?.content;
    if (richContent && typeof richContent === 'object') {
      for (const adKey of UI_AD_RENDERER_KEYS) {
        if (adKey in richContent) return true;
      }
    }

    return false;
  };

  // Safe player response cleaner: preserves streamingData, playbackTracking, and playerConfig
  const stripPlayerAds = (data) => {
    if (!data || typeof data !== 'object') return false;
    let removed = false;

    if (Array.isArray(data)) {
      for (const item of data) {
        if (item && typeof item === 'object' && stripPlayerAds(item)) {
          removed = true;
        }
      }
      return removed;
    }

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

  // Safe UI cleaner: only splices ad entries from arrays; never leaves broken empty wrappers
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
    let blocked = 0;
    if (isVideoBlockingEnabled() && stripPlayerAds(data)) {
      blocked++;
    }
    if (isUiBlockingEnabled() && Array.isArray(data)) {
      for (const item of data) {
        if (item?.response && typeof item.response === 'object') {
          blocked += stripUiAds(item.response);
        }
      }
    }
    if (blocked > 0) {
      notifyBlocked(blocked);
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

  try {
    const rawResp = window.ytplayer?.config?.args?.raw_player_response;
    if (rawResp && typeof rawResp === 'object') {
      cleanPlayerPayload(rawResp);
    }
  } catch {
    // Ignore
  }

  // Intercept window.fetch cleanly for player, ad_break, Shorts, pbj, next, browse, and search APIs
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
      if (!contentType.includes('json') && !contentType.includes('text')) return response;

      const clone = response.clone();
      const text = await clone.text();
      const parsed = parseYouTubeJson(text);
      if (!parsed) return response;

      const changed = isPlayer ? cleanPlayerPayload(parsed.data) : cleanUiPayload(parsed.data);
      if (changed) {
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        const cleanedResp = new Response(parsed.prefix + JSON.stringify(parsed.data), {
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

  // Intercept XMLHttpRequest BEFORE YouTube's own onreadystatechange/addEventListener handlers run
  const cleanXhrIfReady = (xhr) => {
    if (xhr.__ytAdShieldHandled || xhr.readyState !== 4 || xhr.status !== 200) return;
    if (xhr.responseType && xhr.responseType !== 'text' && xhr.responseType !== 'json') return;

    const url = xhr.__ytAdShieldUrl || '';
    const isPlayer = PLAYER_API_RE.test(url);
    const isUi = !isPlayer && UI_API_RE.test(url);
    if (!((isPlayer && isVideoBlockingEnabled()) || (isUi && isUiBlockingEnabled()))) return;

    xhr.__ytAdShieldHandled = true;

    try {
      if (xhr.responseType === 'json') {
        const raw = xhr.response;
        const changed = isPlayer ? cleanPlayerPayload(raw) : cleanUiPayload(raw);
        if (changed) {
          Object.defineProperty(xhr, 'response', { configurable: true, get: () => raw });
        }
        return;
      }

      const parsed = parseYouTubeJson(xhr.responseText);
      if (!parsed) return;

      const changed = isPlayer ? cleanPlayerPayload(parsed.data) : cleanUiPayload(parsed.data);
      if (changed) {
        const cleanedText = parsed.prefix + JSON.stringify(parsed.data);
        Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => cleanedText });
        Object.defineProperty(xhr, 'response', { configurable: true, get: () => cleanedText });
      }
    } catch {
      // Ignore non-JSON or non-configurable XHR responses
    }
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ytAdShieldUrl = typeof url === 'string' ? url : String(url || '');
    this.__ytAdShieldHandled = false;

    // Register inside open() so our listener runs before any YouTube addEventListener
    if (!this.__ytAdShieldListenerAdded) {
      this.__ytAdShieldListenerAdded = true;
      this.addEventListener('readystatechange', function () {
        cleanXhrIfReady(this);
      });
    }

    return originalOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    // Wrap onreadystatechange & onload so we STILL run first even when YouTube uses property handlers
    if (typeof this.onreadystatechange === 'function' && !this.onreadystatechange.__ytAdShieldWrapped) {
      const origCb = this.onreadystatechange;
      const wrapped = function (...cbArgs) {
        cleanXhrIfReady(this);
        return origCb.apply(this, cbArgs);
      };
      wrapped.__ytAdShieldWrapped = true;
      this.onreadystatechange = wrapped;
    }

    if (typeof this.onload === 'function' && !this.onload.__ytAdShieldWrapped) {
      const origLoad = this.onload;
      const wrappedLoad = function (...cbArgs) {
        cleanXhrIfReady(this);
        return origLoad.apply(this, cbArgs);
      };
      wrappedLoad.__ytAdShieldWrapped = true;
      this.onload = wrappedLoad;
    }

    return originalSend.apply(this, args);
  };

  // Silently drop ad-only telemetry beacons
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
