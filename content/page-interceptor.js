(() => {
  'use strict';

  if (window.__ytAdShieldMainLoaded) return;
  window.__ytAdShieldMainLoaded = true;

  // Stealth native-code masking so integrity checks on Function.prototype.toString see native signatures
  const nativeFnMap = new WeakMap();
  const origFnToString = Function.prototype.toString;

  const maskedToString = function toString() {
    if (nativeFnMap.has(this)) {
      return nativeFnMap.get(this);
    }
    return origFnToString.call(this);
  };
  nativeFnMap.set(maskedToString, origFnToString.call(origFnToString));
  try {
    Function.prototype.toString = maskedToString;
  } catch {
    // Ignore if Function.prototype.toString is non-writable
  }

  const maskAsNative = (wrapped, original) => {
    try {
      nativeFnMap.set(wrapped, origFnToString.call(original));
      Object.defineProperty(wrapped, 'name', { value: original.name, configurable: true });
      Object.defineProperty(wrapped, 'length', { value: original.length, configurable: true });
    } catch {
      // Ignore descriptor errors
    }
    return wrapped;
  };

  // Satisfy YouTube's ad_status.js bait check immediately (equivalent to uBO set-constant google_ad_status 1)
  try {
    Object.defineProperty(window, 'google_ad_status', {
      configurable: true,
      enumerable: true,
      get: () => 1,
      set: () => {}
    });
  } catch {
    window.google_ad_status = 1;
  }

  // Optional YouTube ad fields (omitted natively on Premium / non-monetized videos)
  const PLAYER_AD_KEYS = ['adPlacements', 'playerAds', 'adSlots'];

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
    /(\/youtubei\/v1\/(watch|player(?:\/ad_break)?|reel\/reel_item_watch)(?:\?|$)|\/watch\?.*pbj=1)/;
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

    const richContent = item.richItemRenderer?.content;
    if (richContent && typeof richContent === 'object') {
      for (const adKey of UI_AD_RENDERER_KEYS) {
        if (adKey in richContent) return true;
      }
    }

    return false;
  };

  // uBlock-style json-prune for player payloads:
  // Deletes optional ad keys while preserving streamingData, playbackTracking, and playerConfig.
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

    for (const key of PLAYER_AD_KEYS) {
      if (key in data) {
        delete data[key];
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

  const hasPlayerAdCandidate = (obj) =>
    Boolean(
      obj &&
        typeof obj === 'object' &&
        ('adPlacements' in obj ||
          'playerAds' in obj ||
          'adSlots' in obj ||
          'playerResponse' in obj ||
          'auxiliaryUi' in obj)
    );

  // 1. Hook initial global HTML payloads (ytInitialPlayerResponse & ytInitialData)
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

  // 2. Ultra-fast O(1) JSON.parse prune (catches /youtubei/v1/watch multipart/mixed chunks)
  const origJsonParse = JSON.parse;
  const wrappedJsonParse = function parse(...args) {
    const result = origJsonParse.apply(this, args);
    if (!result || typeof result !== 'object' || !isVideoBlockingEnabled()) {
      return result;
    }

    try {
      if (hasPlayerAdCandidate(result)) {
        if (stripPlayerAds(result)) {
          notifyBlocked(1);
        }
      } else if (Array.isArray(result) && result.length > 0 && result.length <= 12) {
        for (const item of result) {
          if (hasPlayerAdCandidate(item) && stripPlayerAds(item)) {
            notifyBlocked(1);
          }
        }
      }
    } catch {
      // Ignore frozen/sealed objects
    }

    return result;
  };
  JSON.parse = maskAsNative(wrappedJsonParse, origJsonParse);

  // 3. Hook Response.prototype.json (catches native C++ fetch().then(r => r.json()))
  const origRespJson = Response.prototype.json;
  const wrappedRespJson = async function json() {
    const data = await origRespJson.call(this);
    const url = this.url || '';
    const isPlayer = PLAYER_API_RE.test(url);
    const isUi = !isPlayer && UI_API_RE.test(url);

    if (isPlayer && isVideoBlockingEnabled()) {
      try {
        cleanPlayerPayload(data);
      } catch {
        // Ignore
      }
    } else if (isUi && (isUiBlockingEnabled() || isVideoBlockingEnabled())) {
      try {
        cleanUiPayload(data);
      } catch {
        // Ignore
      }
    }
    return data;
  };
  Response.prototype.json = maskAsNative(wrappedRespJson, origRespJson);

  // 4. Hook XMLHttpRequest before YouTube's own handlers run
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
      return { prefix, data: origJsonParse(body) };
    } catch {
      return null;
    }
  };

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

  const wrappedOpen = function open(method, url, ...rest) {
    this.__ytAdShieldUrl = typeof url === 'string' ? url : String(url || '');
    this.__ytAdShieldHandled = false;

    if (!this.__ytAdShieldListenerAdded) {
      this.__ytAdShieldListenerAdded = true;
      this.addEventListener('readystatechange', function () {
        cleanXhrIfReady(this);
      });
    }

    return originalOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.open = maskAsNative(wrappedOpen, originalOpen);

  const wrappedSend = function send(...args) {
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
  XMLHttpRequest.prototype.send = maskAsNative(wrappedSend, originalSend);

  // 5. Silently drop ad-only telemetry beacons
  const AD_BEACON_RE =
    /(\/api\/stats\/ads|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.com)/i;
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const origSendBeacon = navigator.sendBeacon;
    const wrappedBeacon = function sendBeacon(url, data) {
      if (
        (isVideoBlockingEnabled() || isUiBlockingEnabled()) &&
        typeof url === 'string' &&
        AD_BEACON_RE.test(url)
      ) {
        return true;
      }
      return origSendBeacon.call(this, url, data);
    };
    navigator.sendBeacon = maskAsNative(wrappedBeacon, origSendBeacon);
  }
  // 6. Auto-HD quality bridge triggered safely on /watch transitions
  const QUALITY_ORDER = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium'];
  const QUALITY_MAP = {
    '2160p': 'hd2160',
    '1440p': 'hd1440',
    '1080p': 'hd1080'
  };

  window.addEventListener('yt-adshield-set-quality', (event) => {
    const requested = QUALITY_MAP[event?.detail?.quality];
    if (!requested) return;
    try {
      const player = document.getElementById('movie_player');
      if (!player || player.classList.contains('ad-showing')) return;
      if (typeof player.getAvailableQualityLevels !== 'function') return;
      const available = player.getAvailableQualityLevels();
      if (!Array.isArray(available) || available.length === 0) return;

      const reqIdx = QUALITY_ORDER.indexOf(requested);
      const chosen =
        available.find((q) => QUALITY_ORDER.indexOf(q) >= reqIdx && QUALITY_ORDER.indexOf(q) !== -1) ||
        available[0];

      if (chosen) {
        if (typeof player.setPlaybackQualityRange === 'function') {
          player.setPlaybackQualityRange(chosen, chosen);
        } else if (typeof player.setPlaybackQuality === 'function') {
          player.setPlaybackQuality(chosen);
        }
      }
    } catch {
      // Ignore player state errors
    }
  });
})();
