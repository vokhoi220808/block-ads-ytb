'use strict';

const RULESET_ID = 'yt_ad_rules';
const sponsorCache = new Map();
const MAX_CACHE_ENTRIES = 150;
const ALLOWED_SPONSOR_CATS = new Set(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'filler']);
let statsQueue = Promise.resolve();

const getTodayKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const pruneDailyStats = (dailyStats) => {
  const clean = {};
  if (!dailyStats || typeof dailyStats !== 'object') return clean;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 14);
  const cutoffKey = getTodayKey(cutoff);
  for (const [key, val] of Object.entries(dailyStats)) {
    if (key >= cutoffKey && typeof val === 'number' && val >= 0) {
      clean[key] = val;
    }
  }
  return clean;
};

const formatBadge = (count) => {
  if (!count || count <= 0) return '';
  if (count >= 1000) return `${Math.floor(count / 1000)}k+`;
  return String(count);
};

const syncRulesetAndBadge = async (state) => {
  const enabled = state.enabled !== false;

  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enabled ? [RULESET_ID] : [],
      disableRulesetIds: enabled ? [] : [RULESET_ID]
    });
  } catch {
    // Ignore if ruleset state already matches
  }

  if (!enabled) {
    await chrome.action.setBadgeText({ text: 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  } else {
    const todayCount = state.lastResetDate === getTodayKey() ? state.blockedToday || 0 : 0;
    await chrome.action.setBadgeText({ text: formatBadge(todayCount) });
    await chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
  }
};

const getDefaultStorage = () => ({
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
  whitelistedChannels: [],
  blockedTotal: 0,
  blockedToday: 0,
  timeSavedSeconds: 0,
  lastResetDate: getTodayKey(),
  dailyStats: {},
  statsByType: { video: 0, ui: 0, sponsor: 0, shorts: 0 }
});

const initDefaults = async () => {
  const today = getTodayKey();
  const data = await chrome.storage.local.get(getDefaultStorage());

  if (data.lastResetDate !== today) {
    data.blockedToday = 0;
    data.lastResetDate = today;
  }
  data.dailyStats = pruneDailyStats(data.dailyStats);
  if (!data.statsByType || typeof data.statsByType !== 'object') {
    data.statsByType = { video: 0, ui: 0, sponsor: 0, shorts: 0 };
  }

  await chrome.storage.local.set(data);
  await syncRulesetAndBadge(data);
};

const fetchSponsorSegments = async (videoId, requestedCategories) => {
  if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return [];

  const validCats = Array.isArray(requestedCategories)
    ? [...new Set(requestedCategories.filter((c) => ALLOWED_SPONSOR_CATS.has(c)))].sort()
    : ['interaction', 'selfpromo', 'sponsor'];

  if (validCats.length === 0) return [];

  const cacheKey = `${videoId}:${validCats.join(',')}`;
  if (sponsorCache.has(cacheKey)) {
    return sponsorCache.get(cacheKey);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const categories = encodeURIComponent(JSON.stringify(validCats));
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${categories}`;
    const res = await fetch(url, { signal: controller.signal });

    let segments = [];
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        segments = data
          .filter((item) => Array.isArray(item.segment) && item.segment.length === 2)
          .map((item) => [item.segment[0], item.segment[1], item.category || 'sponsor']);
      }
    }

    if (sponsorCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = sponsorCache.keys().next().value;
      sponsorCache.delete(oldestKey);
    }
    sponsorCache.set(cacheKey, segments);
    return segments;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};

const enqueueStatsUpdate = (delta, savedDelta, categoryCounts) => {
  statsQueue = statsQueue
    .then(async () => {
      const today = getTodayKey();
      const data = await chrome.storage.local.get({
        enabled: true,
        blockedTotal: 0,
        blockedToday: 0,
        timeSavedSeconds: 0,
        lastResetDate: today,
        dailyStats: {},
        statsByType: { video: 0, ui: 0, sponsor: 0, shorts: 0 }
      });

      if (!data.enabled) {
        return { ok: false };
      }

      const isSameDay = data.lastResetDate === today;
      const nextTotal = (data.blockedTotal || 0) + delta;
      const nextToday = (isSameDay ? data.blockedToday || 0 : 0) + delta;
      const nextSaved = (data.timeSavedSeconds || 0) + savedDelta;

      const dailyStats = pruneDailyStats(data.dailyStats);
      dailyStats[today] = nextToday;

      const statsByType = {
        video: data.statsByType?.video || 0,
        ui: data.statsByType?.ui || 0,
        sponsor: data.statsByType?.sponsor || 0,
        shorts: data.statsByType?.shorts || 0
      };
      if (categoryCounts && typeof categoryCounts === 'object') {
        for (const k of ['video', 'ui', 'sponsor', 'shorts']) {
          const inc = Number(categoryCounts[k]) > 0 ? Math.round(Number(categoryCounts[k])) : 0;
          statsByType[k] += inc;
        }
      }

      await chrome.storage.local.set({
        blockedTotal: nextTotal,
        blockedToday: nextToday,
        timeSavedSeconds: nextSaved,
        lastResetDate: today,
        dailyStats,
        statsByType
      });

      return {
        ok: true,
        blockedTotal: nextTotal,
        blockedToday: nextToday,
        timeSavedSeconds: nextSaved
      };
    })
    .catch(() => ({ ok: false }));

  return statsQueue;
};

chrome.runtime.onInstalled.addListener(() => {
  initDefaults();
});

chrome.runtime.onStartup.addListener(() => {
  initDefaults();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-adblock') return;

  const data = await chrome.storage.local.get({ enabled: true });
  const nextEnabled = !data.enabled;
  await chrome.storage.local.set({ enabled: nextEnabled });

  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (activeTab?.id && activeTab.url?.includes('youtube.com')) {
      chrome.tabs
        .sendMessage(activeTab.id, {
          type: 'ADSHIELD_TOGGLED',
          enabled: nextEnabled
        })
        .catch(() => {});
    }
  } catch {
    // Ignore tab query errors
  }
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.enabled || changes.blockedToday || changes.lastResetDate) {
    const state = await chrome.storage.local.get({
      enabled: true,
      blockedToday: 0,
      lastResetDate: getTodayKey()
    });
    await syncRulesetAndBadge(state);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'AD_BLOCKED') {
    const delta = Number(message.count) > 0 ? Math.round(Number(message.count)) : 0;
    const savedDelta = Number(message.savedSeconds) > 0 ? Math.round(Number(message.savedSeconds)) : 0;

    enqueueStatsUpdate(delta, savedDelta, message.categories).then(sendResponse);
    return true;
  }

  if (message?.type === 'FETCH_SPONSOR_SEGMENTS') {
    fetchSponsorSegments(message.videoId, message.categories).then((segments) => {
      sendResponse({ segments });
    });
    return true;
  }

  if (message?.type === 'GET_DIAGNOSTICS') {
    chrome.declarativeNetRequest
      .getEnabledRulesets()
      .then((rulesets) => {
        sendResponse({
          dnrActive: rulesets.includes(RULESET_ID),
          rulesets,
          sponsorCacheSize: sponsorCache.size,
          version: chrome.runtime.getManifest().version
        });
      })
      .catch(() => {
        sendResponse({
          dnrActive: false,
          rulesets: [],
          sponsorCacheSize: sponsorCache.size,
          version: chrome.runtime.getManifest().version
        });
      });
    return true;
  }

  if (message?.type === 'RESET_STATS') {
    const today = getTodayKey();
    statsQueue = statsQueue
      .then(() =>
        chrome.storage.local.set({
          blockedTotal: 0,
          blockedToday: 0,
          timeSavedSeconds: 0,
          lastResetDate: today,
          dailyStats: {},
          statsByType: { video: 0, ui: 0, sponsor: 0, shorts: 0 }
        })
      )
      .then(() => ({ ok: true }))
      .catch(() => ({ ok: false }));

    statsQueue.then(sendResponse);
    return true;
  }

  if (message?.type === 'RESTORE_DEFAULTS') {
    statsQueue = statsQueue
      .then(async () => {
        const current = await chrome.storage.local.get({
          blockedTotal: 0,
          blockedToday: 0,
          timeSavedSeconds: 0,
          lastResetDate: getTodayKey(),
          dailyStats: {},
          statsByType: { video: 0, ui: 0, sponsor: 0, shorts: 0 }
        });
        const defaults = getDefaultStorage();
        await chrome.storage.local.set({
          ...defaults,
          blockedTotal: current.blockedTotal,
          blockedToday: current.blockedToday,
          timeSavedSeconds: current.timeSavedSeconds,
          lastResetDate: current.lastResetDate,
          dailyStats: current.dailyStats,
          statsByType: current.statsByType
        });
        return { ok: true };
      })
      .catch(() => ({ ok: false }));

    statsQueue.then(sendResponse);
    return true;
  }
});
