'use strict';

const Shared = globalThis.YTAdShieldShared;

const toggleEl = document.getElementById('toggle-enabled');
const langToggleBtn = document.getElementById('lang-toggle');
const statusBanner = document.getElementById('status-banner');
const statusText = document.getElementById('status-text');
const blockedTodayEl = document.getElementById('blocked-today');
const blockedTotalEl = document.getElementById('blocked-total');
const timeSavedEl = document.getElementById('time-saved');
const sparklineChartEl = document.getElementById('sparkline-chart');
const chartPeakEl = document.getElementById('chart-peak');

const optVideoEl = document.getElementById('opt-video');
const optSkipEl = document.getElementById('opt-skip');
const optUiEl = document.getElementById('opt-ui');
const optSponsorEl = document.getElementById('opt-sponsor');
const optConfirmEl = document.getElementById('opt-confirm');
const optHideShortsEl = document.getElementById('opt-hide-shorts');
const optHideEndCardsEl = document.getElementById('opt-hide-endcards');
const optQualityEl = document.getElementById('opt-quality');

const sponsorCatPillsEl = document.getElementById('sponsor-cat-pills');
const channelBox = document.getElementById('channel-box');
const channelNameEl = document.getElementById('channel-name');
const toggleWhitelistBtn = document.getElementById('toggle-whitelist');
const whitelistForm = document.getElementById('whitelist-form');
const whitelistInput = document.getElementById('whitelist-input');
const whitelistEmptyEl = document.getElementById('whitelist-empty');
const whitelistListEl = document.getElementById('whitelist-list');

const noticeEl = document.getElementById('popup-notice');
const reloadYtBtn = document.getElementById('reload-yt');
const openOptionsBtn = document.getElementById('open-options');
const exportCfgBtn = document.getElementById('export-cfg');
const importCfgBtn = document.getElementById('import-cfg');
const importFileEl = document.getElementById('import-file');
const resetStatsBtn = document.getElementById('reset-stats');

let currentChannel = null;
let cachedState = null;
let activeYouTubeTabId = null;
let noticeTimer = null;
let resetConfirmTimer = null;
let awaitingResetConfirm = false;

const tr = (key) => Shared.t(cachedState?.lang || 'vi', key);

const applyI18n = (lang) => {
  document.documentElement.lang = lang;
  langToggleBtn.textContent = lang.toUpperCase();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = Shared.t(lang, key);
  });
  whitelistInput.placeholder = Shared.t(lang, 'whitelistPlaceholder');
};

const showNotice = (text, isError = false) => {
  noticeEl.textContent = text;
  noticeEl.classList.toggle('error', isError);
  noticeEl.classList.remove('hidden');

  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    noticeEl.classList.add('hidden');
  }, 2600);
};

const isWhitelisted = (channel, list) => {
  if (!channel || !Array.isArray(list)) return false;
  return list.some((ch) => ch.id === channel.id || (ch.name && ch.name === channel.name));
};

const renderSparkline = (dailyStats = {}, lang = 'vi') => {
  const days = Shared.getLast7DaysKeys();
  const today = Shared.getTodayKey();
  const values = days.map((key) => Number(dailyStats[key]) || 0);
  const maxVal = Math.max(...values, 1);

  chartPeakEl.textContent = `Peak: ${Math.max(...values).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')}`;
  sparklineChartEl.innerHTML = '';

  days.forEach((key, idx) => {
    const val = values[idx];
    const pct = val > 0 ? Math.max(14, Math.round((val / maxVal) * 100)) : 8;
    const col = document.createElement('div');
    col.className = `spark-col${key === today ? ' today' : ''}`;
    col.title = `${key}: ${val}`;

    const barWrap = document.createElement('div');
    barWrap.className = 'spark-bar-wrap';

    const bar = document.createElement('div');
    bar.className = `spark-bar${val > 0 ? ' has-data' : ''}`;
    bar.style.height = `${pct}%`;
    barWrap.appendChild(bar);

    const dayLabel = document.createElement('span');
    dayLabel.className = 'spark-day';
    dayLabel.textContent = key.slice(8);

    col.append(barWrap, dayLabel);
    sparklineChartEl.appendChild(col);
  });
};

const renderSponsorCategories = (activeCats = [], lang = 'vi') => {
  sponsorCatPillsEl.innerHTML = '';
  const activeSet = new Set(Array.isArray(activeCats) ? activeCats : Shared.DEFAULT_SPONSOR_CATEGORIES);

  for (const cat of Shared.ALL_SPONSOR_CATEGORIES) {
    const isOn = activeSet.has(cat.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-pill${isOn ? ' active' : ''}`;

    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = cat.color;

    const text = document.createElement('span');
    text.textContent = Shared.t(lang, `cat_${cat.id}`);

    btn.append(swatch, text);
    btn.addEventListener('click', () => {
      const next = new Set(activeSet);
      if (next.has(cat.id)) {
        next.delete(cat.id);
      } else {
        next.add(cat.id);
      }
      chrome.storage.local.set({ sponsorCategories: [...next] });
    });

    sponsorCatPillsEl.appendChild(btn);
  }
};

const renderWhitelist = (list) => {
  whitelistListEl.innerHTML = '';
  const hasItems = Array.isArray(list) && list.length > 0;
  whitelistEmptyEl.classList.toggle('hidden', hasItems);
  if (!hasItems) return;

  for (const ch of list) {
    const li = document.createElement('li');
    li.className = 'whitelist-chip';

    const label = document.createElement('span');
    label.textContent = ch.name || ch.id;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => {
      const next = (cachedState?.whitelistedChannels || []).filter((item) => item.id !== ch.id);
      chrome.storage.local.set({ whitelistedChannels: next });
    });

    li.append(label, removeBtn);
    whitelistListEl.appendChild(li);
  }
};

const renderState = (data) => {
  cachedState = data;
  const lang = data.lang === 'en' ? 'en' : 'vi';
  applyI18n(lang);

  const enabled = data.enabled !== false;
  const today = Shared.getTodayKey();
  const todayCount = data.lastResetDate === today ? data.blockedToday || 0 : 0;
  const totalCount = data.blockedTotal || 0;
  const list = data.whitelistedChannels || [];
  const channelAllowed = isWhitelisted(currentChannel, list);

  toggleEl.checked = enabled;
  optVideoEl.checked = data.blockVideoAds !== false;
  optSkipEl.checked = data.autoSkipAds !== false;
  optUiEl.checked = data.blockUiAds !== false;
  optSponsorEl.checked = data.skipSponsors !== false;
  optConfirmEl.checked = data.autoConfirmWatching !== false;
  optHideShortsEl.checked = Boolean(data.hideShortsShelf);
  optHideEndCardsEl.checked = Boolean(data.hideEndCards);
  optQualityEl.value = data.autoQuality || 'off';

  statusBanner.classList.toggle('active', enabled && !channelAllowed);
  statusBanner.classList.toggle('whitelisted', enabled && channelAllowed);

  if (!enabled) {
    statusText.textContent = Shared.t(lang, 'statusPaused');
  } else if (channelAllowed) {
    statusText.textContent = Shared.t(lang, 'statusWhitelisted');
  } else {
    statusText.textContent = Shared.t(lang, 'statusProtected');
  }

  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  blockedTodayEl.textContent = todayCount.toLocaleString(locale);
  blockedTotalEl.textContent = totalCount.toLocaleString(locale);
  timeSavedEl.textContent = Shared.formatDuration(data.timeSavedSeconds, lang);

  if (currentChannel) {
    channelBox.classList.remove('hidden');
    channelNameEl.textContent = currentChannel.name;
    toggleWhitelistBtn.textContent = channelAllowed
      ? Shared.t(lang, 'whitelistRemove')
      : Shared.t(lang, 'whitelistAdd');
    toggleWhitelistBtn.classList.toggle('is-whitelisted', channelAllowed);
  } else {
    channelBox.classList.add('hidden');
  }

  reloadYtBtn.disabled = activeYouTubeTabId === null;
  renderSparkline(data.dailyStats, lang);
  renderSponsorCategories(data.sponsorCategories, lang);
  renderWhitelist(list);
};

// Tab switching
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      const isActive = b.dataset.tab === target;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${target}`);
    });
  });
});

const loadAll = async () => {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (activeTab?.id && activeTab.url?.includes('youtube.com')) {
      activeYouTubeTabId = activeTab.id;
      const res = await chrome.tabs.sendMessage(activeTab.id, { type: 'GET_CHANNEL_INFO' });
      currentChannel = res?.channel || null;
    } else {
      activeYouTubeTabId = null;
      currentChannel = null;
    }
  } catch {
    currentChannel = null;
  }

  chrome.storage.local.get(Shared.getDefaultSettings(), renderState);
};

loadAll();

chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName !== 'local') return;
  chrome.storage.local.get(Shared.getDefaultSettings(), renderState);
});

langToggleBtn.addEventListener('click', () => {
  const nextLang = cachedState?.lang === 'en' ? 'vi' : 'en';
  chrome.storage.local.set({ lang: nextLang });
});

toggleEl.addEventListener('change', () => chrome.storage.local.set({ enabled: toggleEl.checked }));
optVideoEl.addEventListener('change', () => chrome.storage.local.set({ blockVideoAds: optVideoEl.checked }));
optSkipEl.addEventListener('change', () => chrome.storage.local.set({ autoSkipAds: optSkipEl.checked }));
optUiEl.addEventListener('change', () => chrome.storage.local.set({ blockUiAds: optUiEl.checked }));
optSponsorEl.addEventListener('change', () => chrome.storage.local.set({ skipSponsors: optSponsorEl.checked }));
optConfirmEl.addEventListener('change', () => chrome.storage.local.set({ autoConfirmWatching: optConfirmEl.checked }));
optHideShortsEl.addEventListener('change', () => chrome.storage.local.set({ hideShortsShelf: optHideShortsEl.checked }));
optHideEndCardsEl.addEventListener('change', () => chrome.storage.local.set({ hideEndCards: optHideEndCardsEl.checked }));
optQualityEl.addEventListener('change', () => chrome.storage.local.set({ autoQuality: optQualityEl.value }));

toggleWhitelistBtn.addEventListener('click', () => {
  if (!currentChannel || !cachedState) return;
  const list = cachedState.whitelistedChannels || [];
  const exists = isWhitelisted(currentChannel, list);
  const next = exists
    ? list.filter((ch) => ch.id !== currentChannel.id && ch.name !== currentChannel.name)
    : Shared.dedupeChannels([...list, currentChannel]);
  chrome.storage.local.set({ whitelistedChannels: next });
});

whitelistForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = whitelistInput.value.trim();
  if (!raw || !cachedState) return;
  const next = Shared.dedupeChannels([
    ...(cachedState.whitelistedChannels || []),
    { id: raw, name: raw }
  ]);
  chrome.storage.local.set({ whitelistedChannels: next });
  whitelistInput.value = '';
});

reloadYtBtn.addEventListener('click', () => {
  if (activeYouTubeTabId !== null) {
    chrome.tabs.reload(activeYouTubeTabId);
    window.close();
  }
});

openOptionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

resetStatsBtn.addEventListener('click', () => {
  if (!awaitingResetConfirm) {
    awaitingResetConfirm = true;
    resetStatsBtn.textContent = tr('resetConfirm');
    resetStatsBtn.classList.add('btn-danger');
    clearTimeout(resetConfirmTimer);
    resetConfirmTimer = setTimeout(() => {
      awaitingResetConfirm = false;
      resetStatsBtn.textContent = tr('resetBtn');
      resetStatsBtn.classList.remove('btn-danger');
    }, 3000);
    return;
  }

  clearTimeout(resetConfirmTimer);
  awaitingResetConfirm = false;
  resetStatsBtn.textContent = tr('resetBtn');
  resetStatsBtn.classList.remove('btn-danger');
  chrome.runtime.sendMessage({ type: 'RESET_STATS' }, () => {
    showNotice(tr('noticeReset'));
  });
});

exportCfgBtn.addEventListener('click', () => {
  if (!cachedState) return;
  const payload = {
    enabled: cachedState.enabled !== false,
    lang: cachedState.lang || 'vi',
    blockVideoAds: cachedState.blockVideoAds !== false,
    blockUiAds: cachedState.blockUiAds !== false,
    autoSkipAds: cachedState.autoSkipAds !== false,
    skipSponsors: cachedState.skipSponsors !== false,
    sponsorCategories: Array.isArray(cachedState.sponsorCategories)
      ? cachedState.sponsorCategories
      : Shared.DEFAULT_SPONSOR_CATEGORIES,
    autoConfirmWatching: cachedState.autoConfirmWatching !== false,
    hideShortsShelf: Boolean(cachedState.hideShortsShelf),
    hideEndCards: Boolean(cachedState.hideEndCards),
    autoQuality: cachedState.autoQuality || 'off',
    whitelistedChannels: Array.isArray(cachedState.whitelistedChannels)
      ? cachedState.whitelistedChannels
      : []
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'yt-adshield-settings.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showNotice(tr('noticeExported'));
});

importCfgBtn.addEventListener('click', () => {
  importFileEl.click();
});

importFileEl.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid');

    const update = {};
    for (const key of [
      'enabled',
      'blockVideoAds',
      'blockUiAds',
      'autoSkipAds',
      'skipSponsors',
      'autoConfirmWatching',
      'hideShortsShelf',
      'hideEndCards'
    ]) {
      if (typeof parsed[key] === 'boolean') update[key] = parsed[key];
    }
    if (parsed.lang === 'vi' || parsed.lang === 'en') update.lang = parsed.lang;
    if (['off', '1080p', '1440p', '2160p'].includes(parsed.autoQuality)) {
      update.autoQuality = parsed.autoQuality;
    }
    if (Array.isArray(parsed.sponsorCategories)) {
      const validIds = new Set(Shared.ALL_SPONSOR_CATEGORIES.map((c) => c.id));
      update.sponsorCategories = [...new Set(parsed.sponsorCategories.filter((c) => validIds.has(c)))];
    }
    if (Array.isArray(parsed.whitelistedChannels)) {
      update.whitelistedChannels = Shared.dedupeChannels(parsed.whitelistedChannels);
    }

    if (Object.keys(update).length > 0) {
      await chrome.storage.local.set(update);
      showNotice(tr('noticeImported'));
    } else {
      showNotice(tr('noticeNoValidKeys'), true);
    }
  } catch {
    showNotice(tr('noticeInvalidFile'), true);
  } finally {
    importFileEl.value = '';
  }
});
