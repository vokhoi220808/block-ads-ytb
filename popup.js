'use strict';

const toggleEl = document.getElementById('toggle-enabled');
const statusBanner = document.getElementById('status-banner');
const statusText = document.getElementById('status-text');
const blockedTodayEl = document.getElementById('blocked-today');
const blockedTotalEl = document.getElementById('blocked-total');
const timeSavedEl = document.getElementById('time-saved');
const optVideoEl = document.getElementById('opt-video');
const optSkipEl = document.getElementById('opt-skip');
const optUiEl = document.getElementById('opt-ui');
const optSponsorEl = document.getElementById('opt-sponsor');
const optConfirmEl = document.getElementById('opt-confirm');
const channelBox = document.getElementById('channel-box');
const channelNameEl = document.getElementById('channel-name');
const toggleWhitelistBtn = document.getElementById('toggle-whitelist');
const whitelistPanel = document.getElementById('whitelist-panel');
const whitelistListEl = document.getElementById('whitelist-list');
const noticeEl = document.getElementById('popup-notice');
const reloadYtBtn = document.getElementById('reload-yt');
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

const getTodayKey = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getDefaultStorageQuery = () => ({
  enabled: true,
  blockVideoAds: true,
  blockUiAds: true,
  autoSkipAds: true,
  skipSponsors: true,
  autoConfirmWatching: true,
  whitelistedChannels: [],
  blockedTotal: 0,
  blockedToday: 0,
  timeSavedSeconds: 0,
  lastResetDate: getTodayKey()
});

const showNotice = (text, isError = false) => {
  noticeEl.textContent = text;
  noticeEl.classList.toggle('error', isError);
  noticeEl.classList.remove('hidden');

  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    noticeEl.classList.add('hidden');
  }, 2600);
};

const formatDuration = (totalSec) => {
  const sec = Math.max(0, Math.round(totalSec || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec > 0 ? `${mins}p ${remSec}s` : `${mins}p`;
  const hours = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hours}g ${remMin}p` : `${hours}g`;
};

const isWhitelisted = (channel, list) => {
  if (!channel || !Array.isArray(list)) return false;
  return list.some((ch) => ch.id === channel.id || (ch.name && ch.name === channel.name));
};

const dedupeChannels = (list) => {
  const seen = new Set();
  const result = [];
  for (const ch of list) {
    if (!ch || typeof ch.id !== 'string' || typeof ch.name !== 'string') continue;
    const key = ch.id.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ id: key, name: ch.name.trim() || key });
  }
  return result;
};

const renderWhitelist = (list) => {
  whitelistListEl.innerHTML = '';
  if (!Array.isArray(list) || list.length === 0) {
    whitelistPanel.classList.add('hidden');
    return;
  }

  whitelistPanel.classList.remove('hidden');
  for (const ch of list) {
    const li = document.createElement('li');
    li.className = 'whitelist-chip';

    const label = document.createElement('span');
    label.textContent = ch.name || ch.id;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.title = 'Xóa khỏi danh sách';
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
  const enabled = data.enabled !== false;
  const today = getTodayKey();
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

  statusBanner.classList.toggle('active', enabled && !channelAllowed);
  statusBanner.classList.toggle('whitelisted', enabled && channelAllowed);

  if (!enabled) {
    statusText.textContent = 'Đã tạm dừng chặn quảng cáo';
  } else if (channelAllowed) {
    statusText.textContent = 'Đang cho phép quảng cáo trên kênh này';
  } else {
    statusText.textContent = 'Đang bảo vệ trên YouTube';
  }

  blockedTodayEl.textContent = todayCount.toLocaleString('vi-VN');
  blockedTotalEl.textContent = totalCount.toLocaleString('vi-VN');
  timeSavedEl.textContent = formatDuration(data.timeSavedSeconds);

  if (currentChannel) {
    channelBox.classList.remove('hidden');
    channelNameEl.textContent = currentChannel.name;
    toggleWhitelistBtn.textContent = channelAllowed ? 'Chặn lại kênh' : 'Bỏ qua kênh';
    toggleWhitelistBtn.classList.toggle('is-whitelisted', channelAllowed);
  } else {
    channelBox.classList.add('hidden');
  }

  reloadYtBtn.disabled = activeYouTubeTabId === null;
  renderWhitelist(list);
};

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

  chrome.storage.local.get(getDefaultStorageQuery(), renderState);
};

loadAll();

chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName !== 'local') return;
  chrome.storage.local.get(getDefaultStorageQuery(), renderState);
});

toggleEl.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: toggleEl.checked });
});

optVideoEl.addEventListener('change', () => {
  chrome.storage.local.set({ blockVideoAds: optVideoEl.checked });
});

optSkipEl.addEventListener('change', () => {
  chrome.storage.local.set({ autoSkipAds: optSkipEl.checked });
});

optUiEl.addEventListener('change', () => {
  chrome.storage.local.set({ blockUiAds: optUiEl.checked });
});

optSponsorEl.addEventListener('change', () => {
  chrome.storage.local.set({ skipSponsors: optSponsorEl.checked });
});

optConfirmEl.addEventListener('change', () => {
  chrome.storage.local.set({ autoConfirmWatching: optConfirmEl.checked });
});

toggleWhitelistBtn.addEventListener('click', () => {
  if (!currentChannel || !cachedState) return;
  const list = cachedState.whitelistedChannels || [];
  const exists = isWhitelisted(currentChannel, list);
  const next = exists
    ? list.filter((ch) => ch.id !== currentChannel.id && ch.name !== currentChannel.name)
    : dedupeChannels([...list, currentChannel]);
  chrome.storage.local.set({ whitelistedChannels: next });
});

resetStatsBtn.addEventListener('click', () => {
  if (!awaitingResetConfirm) {
    awaitingResetConfirm = true;
    resetStatsBtn.textContent = 'Xác nhận?';
    resetStatsBtn.classList.add('btn-danger');
    clearTimeout(resetConfirmTimer);
    resetConfirmTimer = setTimeout(() => {
      awaitingResetConfirm = false;
      resetStatsBtn.textContent = 'Đặt lại';
      resetStatsBtn.classList.remove('btn-danger');
    }, 3000);
    return;
  }

  clearTimeout(resetConfirmTimer);
  awaitingResetConfirm = false;
  resetStatsBtn.textContent = 'Đặt lại';
  resetStatsBtn.classList.remove('btn-danger');
  chrome.runtime.sendMessage({ type: 'RESET_STATS' }, () => {
    showNotice('Đã đặt lại toàn bộ thống kê.');
  });
});

reloadYtBtn.addEventListener('click', () => {
  if (activeYouTubeTabId !== null) {
    chrome.tabs.reload(activeYouTubeTabId);
    window.close();
  }
});

exportCfgBtn.addEventListener('click', () => {
  if (!cachedState) return;
  const payload = {
    enabled: cachedState.enabled !== false,
    blockVideoAds: cachedState.blockVideoAds !== false,
    blockUiAds: cachedState.blockUiAds !== false,
    autoSkipAds: cachedState.autoSkipAds !== false,
    skipSponsors: cachedState.skipSponsors !== false,
    autoConfirmWatching: cachedState.autoConfirmWatching !== false,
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
  showNotice('Đã xuất tệp cấu hình yt-adshield-settings.json.');
});

importCfgBtn.addEventListener('click', () => {
  importFileEl.click();
});

importFileEl.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid JSON');
    }
    const update = {};
    for (const key of [
      'enabled',
      'blockVideoAds',
      'blockUiAds',
      'autoSkipAds',
      'skipSponsors',
      'autoConfirmWatching'
    ]) {
      if (typeof parsed[key] === 'boolean') update[key] = parsed[key];
    }
    if (Array.isArray(parsed.whitelistedChannels)) {
      update.whitelistedChannels = dedupeChannels(parsed.whitelistedChannels);
    }
    if (Object.keys(update).length > 0) {
      await chrome.storage.local.set(update);
      showNotice('Đã nhập cài đặt thành công!');
    } else {
      showNotice('Tệp không chứa cài đặt hợp lệ.', true);
    }
  } catch {
    showNotice('Tệp JSON không hợp lệ!', true);
  } finally {
    importFileEl.value = '';
  }
});
