'use strict';

const Shared = globalThis.YTAdShieldShared;

const langToggleBtn = document.getElementById('lang-toggle');
const toggleEnabledEl = document.getElementById('toggle-enabled');
const masterStatusText = document.getElementById('master-status-text');
const dashNoticeEl = document.getElementById('dash-notice');

const kpiTodayEl = document.getElementById('kpi-today');
const kpiTotalEl = document.getElementById('kpi-total');
const kpiSavedEl = document.getElementById('kpi-saved');
const dashChartEl = document.getElementById('dash-chart');
const dashChartPeakEl = document.getElementById('dash-chart-peak');
const breakdownListEl = document.getElementById('breakdown-list');

const optVideoEl = document.getElementById('opt-video');
const optSkipEl = document.getElementById('opt-skip');
const optUiEl = document.getElementById('opt-ui');
const optSponsorEl = document.getElementById('opt-sponsor');
const optConfirmEl = document.getElementById('opt-confirm');
const optHideShortsEl = document.getElementById('opt-hide-shorts');
const optHideEndCardsEl = document.getElementById('opt-hide-endcards');
const optQualityEl = document.getElementById('opt-quality');

const dashSponsorCatsEl = document.getElementById('dash-sponsor-cats');
const dashWhitelistForm = document.getElementById('dash-whitelist-form');
const dashWhitelistInput = document.getElementById('dash-whitelist-input');
const dashWhitelistEmptyEl = document.getElementById('dash-whitelist-empty');
const dashWhitelistListEl = document.getElementById('dash-whitelist-list');

const diagDnrEl = document.getElementById('diag-dnr');
const diagCacheEl = document.getElementById('diag-cache');
const diagVersionEl = document.getElementById('diag-version');
const diagStatusEl = document.getElementById('diag-status');
const sidebarVersionEl = document.getElementById('sidebar-version');

const dashExportBtn = document.getElementById('dash-export');
const dashImportBtn = document.getElementById('dash-import');
const dashImportFileEl = document.getElementById('dash-import-file');
const dashDefaultsBtn = document.getElementById('dash-defaults');
const dashResetBtn = document.getElementById('dash-reset');

let cachedState = null;
let noticeTimer = null;

const tr = (key) => Shared.t(cachedState?.lang || 'vi', key);

const showNotice = (text, isError = false) => {
  dashNoticeEl.textContent = text;
  dashNoticeEl.classList.toggle('error', isError);
  dashNoticeEl.classList.remove('hidden');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => dashNoticeEl.classList.add('hidden'), 3000);
};

const applyI18n = (lang) => {
  document.documentElement.lang = lang;
  langToggleBtn.textContent = lang === 'en' ? 'Language: EN' : 'Ngôn ngữ: VI';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = Shared.t(lang, key);
  });
  dashWhitelistInput.placeholder = Shared.t(lang, 'whitelistPlaceholder');
};

const renderBarChart = (dailyStats = {}, lang = 'vi') => {
  const days = Shared.getLast7DaysKeys();
  const values = days.map((k) => Number(dailyStats[k]) || 0);
  const maxVal = Math.max(...values, 1);
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';

  dashChartPeakEl.textContent = `Peak: ${Math.max(...values).toLocaleString(locale)}`;
  dashChartEl.innerHTML = '';

  days.forEach((key, idx) => {
    const val = values[idx];
    const pct = val > 0 ? Math.max(10, Math.round((val / maxVal) * 100)) : 5;

    const col = document.createElement('div');
    col.className = 'bar-col';

    const valEl = document.createElement('span');
    valEl.className = 'bar-val';
    valEl.textContent = val > 0 ? String(val) : '';

    const wrap = document.createElement('div');
    wrap.className = 'bar-wrap';

    const fill = document.createElement('div');
    fill.className = `bar-fill${val > 0 ? ' has-data' : ''}`;
    fill.style.height = `${pct}%`;
    wrap.appendChild(fill);

    const lbl = document.createElement('span');
    lbl.className = 'bar-label';
    lbl.textContent = key.slice(5);

    col.append(valEl, wrap, lbl);
    dashChartEl.appendChild(col);
  });
};

const renderBreakdown = (statsByType = {}, lang = 'vi') => {
  const rows = [
    { key: 'video', label: Shared.t(lang, 'typeVideo'), color: '#ef4444' },
    { key: 'ui', label: Shared.t(lang, 'typeUi'), color: '#f59e0b' },
    { key: 'sponsor', label: Shared.t(lang, 'typeSponsor'), color: '#10b981' },
    { key: 'shorts', label: Shared.t(lang, 'typeShorts'), color: '#a855f7' }
  ];

  const total = Math.max(
    rows.reduce((sum, r) => sum + (Number(statsByType[r.key]) || 0), 0),
    1
  );
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';

  breakdownListEl.innerHTML = '';
  for (const row of rows) {
    const count = Number(statsByType[row.key]) || 0;
    const pct = Math.round((count / total) * 100);

    const item = document.createElement('div');
    item.className = 'breakdown-item';

    const top = document.createElement('div');
    top.className = 'breakdown-top';

    const name = document.createElement('span');
    name.textContent = row.label;

    const num = document.createElement('strong');
    num.textContent = `${count.toLocaleString(locale)} (${pct}%)`;

    top.append(name, num);

    const track = document.createElement('div');
    track.className = 'breakdown-track';

    const bar = document.createElement('div');
    bar.className = 'breakdown-bar';
    bar.style.width = `${count > 0 ? Math.max(pct, 4) : 0}%`;
    bar.style.background = row.color;

    track.appendChild(bar);
    item.append(top, track);
    breakdownListEl.appendChild(item);
  }
};

const renderSponsorCats = (activeCats = [], lang = 'vi') => {
  dashSponsorCatsEl.innerHTML = '';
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
      if (next.has(cat.id)) next.delete(cat.id);
      else next.add(cat.id);
      chrome.storage.local.set({ sponsorCategories: [...next] });
    });

    dashSponsorCatsEl.appendChild(btn);
  }
};

const renderWhitelist = (list = []) => {
  dashWhitelistListEl.innerHTML = '';
  const hasItems = Array.isArray(list) && list.length > 0;
  dashWhitelistEmptyEl.classList.toggle('hidden', hasItems);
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
    dashWhitelistListEl.appendChild(li);
  }
};

const refreshDiagnostics = () => {
  const lang = cachedState?.lang === 'en' ? 'en' : 'vi';
  chrome.runtime.sendMessage({ type: 'GET_DIAGNOSTICS' }, (res) => {
    if (!res) return;
    diagDnrEl.textContent = res.dnrActive ? Shared.t(lang, 'diagDnrOk') : Shared.t(lang, 'diagDnrOff');
    diagCacheEl.textContent = `${res.sponsorCacheSize || 0} videos`;
    diagVersionEl.textContent = `v${res.version || '3.0.0'}`;
    sidebarVersionEl.textContent = `v${res.version || '3.0.0'}`;
    diagStatusEl.textContent =
      cachedState?.enabled !== false ? Shared.t(lang, 'statusProtected') : Shared.t(lang, 'statusPaused');
  });
};

const renderState = (data) => {
  cachedState = data;
  const lang = data.lang === 'en' ? 'en' : 'vi';
  applyI18n(lang);

  const enabled = data.enabled !== false;
  const today = Shared.getTodayKey();
  const todayCount = data.lastResetDate === today ? data.blockedToday || 0 : 0;
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';

  toggleEnabledEl.checked = enabled;
  masterStatusText.classList.toggle('active', enabled);
  masterStatusText.textContent = enabled
    ? Shared.t(lang, 'statusProtected')
    : Shared.t(lang, 'statusPaused');

  kpiTodayEl.textContent = todayCount.toLocaleString(locale);
  kpiTotalEl.textContent = (data.blockedTotal || 0).toLocaleString(locale);
  kpiSavedEl.textContent = Shared.formatDuration(data.timeSavedSeconds, lang);

  optVideoEl.checked = data.blockVideoAds !== false;
  optSkipEl.checked = data.autoSkipAds !== false;
  optUiEl.checked = data.blockUiAds !== false;
  optSponsorEl.checked = data.skipSponsors !== false;
  optConfirmEl.checked = data.autoConfirmWatching !== false;
  optHideShortsEl.checked = Boolean(data.hideShortsShelf);
  optHideEndCardsEl.checked = Boolean(data.hideEndCards);
  optQualityEl.value = data.autoQuality || 'off';

  renderBarChart(data.dailyStats, lang);
  renderBreakdown(data.statsByType, lang);
  renderSponsorCats(data.sponsorCategories, lang);
  renderWhitelist(data.whitelistedChannels);
  refreshDiagnostics();
};

// Sidebar navigation
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.section;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.section === target));
    document.querySelectorAll('.section').forEach((sec) => sec.classList.toggle('active', sec.id === `sec-${target}`));
    if (target === 'system') refreshDiagnostics();
  });
});

chrome.storage.local.get(Shared.getDefaultSettings(), renderState);
chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName !== 'local') return;
  chrome.storage.local.get(Shared.getDefaultSettings(), renderState);
});

langToggleBtn.addEventListener('click', () => {
  const nextLang = cachedState?.lang === 'en' ? 'vi' : 'en';
  chrome.storage.local.set({ lang: nextLang });
});

toggleEnabledEl.addEventListener('change', () => chrome.storage.local.set({ enabled: toggleEnabledEl.checked }));
optVideoEl.addEventListener('change', () => chrome.storage.local.set({ blockVideoAds: optVideoEl.checked }));
optSkipEl.addEventListener('change', () => chrome.storage.local.set({ autoSkipAds: optSkipEl.checked }));
optUiEl.addEventListener('change', () => chrome.storage.local.set({ blockUiAds: optUiEl.checked }));
optSponsorEl.addEventListener('change', () => chrome.storage.local.set({ skipSponsors: optSponsorEl.checked }));
optConfirmEl.addEventListener('change', () => chrome.storage.local.set({ autoConfirmWatching: optConfirmEl.checked }));
optHideShortsEl.addEventListener('change', () => chrome.storage.local.set({ hideShortsShelf: optHideShortsEl.checked }));
optHideEndCardsEl.addEventListener('change', () => chrome.storage.local.set({ hideEndCards: optHideEndCardsEl.checked }));
optQualityEl.addEventListener('change', () => chrome.storage.local.set({ autoQuality: optQualityEl.value }));

dashWhitelistForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = dashWhitelistInput.value.trim();
  if (!raw || !cachedState) return;
  const next = Shared.dedupeChannels([
    ...(cachedState.whitelistedChannels || []),
    { id: raw, name: raw }
  ]);
  chrome.storage.local.set({ whitelistedChannels: next });
  dashWhitelistInput.value = '';
});

dashExportBtn.addEventListener('click', () => {
  if (!cachedState) return;
  const payload = {
    enabled: cachedState.enabled !== false,
    lang: cachedState.lang || 'vi',
    blockVideoAds: cachedState.blockVideoAds !== false,
    blockUiAds: cachedState.blockUiAds !== false,
    autoSkipAds: cachedState.autoSkipAds !== false,
    skipSponsors: cachedState.skipSponsors !== false,
    sponsorCategories: cachedState.sponsorCategories || Shared.DEFAULT_SPONSOR_CATEGORIES,
    autoConfirmWatching: cachedState.autoConfirmWatching !== false,
    hideShortsShelf: Boolean(cachedState.hideShortsShelf),
    hideEndCards: Boolean(cachedState.hideEndCards),
    autoQuality: cachedState.autoQuality || 'off',
    whitelistedChannels: cachedState.whitelistedChannels || []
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

dashImportBtn.addEventListener('click', () => dashImportFileEl.click());

dashImportFileEl.addEventListener('change', async (event) => {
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
    dashImportFileEl.value = '';
  }
});

dashDefaultsBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'RESTORE_DEFAULTS' }, () => {
    showNotice(tr('noticeDefaults'));
  });
});

dashResetBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'RESET_STATS' }, () => {
    showNotice(tr('noticeReset'));
  });
});
