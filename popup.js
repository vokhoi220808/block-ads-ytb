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
const channelBox = document.getElementById('channel-box');
const channelNameEl = document.getElementById('channel-name');
const toggleWhitelistBtn = document.getElementById('toggle-whitelist');
const whitelistPanel = document.getElementById('whitelist-panel');
const whitelistListEl = document.getElementById('whitelist-list');
const reloadYtBtn = document.getElementById('reload-yt');
const exportCfgBtn = document.getElementById('export-cfg');
const importCfgBtn = document.getElementById('import-cfg');
const importFileEl = document.getElementById('import-file');
const resetStatsBtn = document.getElementById('reset-stats');

let currentChannel = null;
let cachedState = null;

const getTodayKey = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

  renderWhitelist(list);
};

const loadAll = async () => {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (activeTab?.id && activeTab.url?.includes('youtube.com')) {
      const res = await chrome.tabs.sendMessage(activeTab.id, { type: 'GET_CHANNEL_INFO' });
      currentChannel = res?.channel || null;
    }
  } catch {
    currentChannel = null;
  }

  chrome.storage.local.get(
    {
      enabled: true,
      blockVideoAds: true,
      blockUiAds: true,
      autoSkipAds: true,
      skipSponsors: true,
      whitelistedChannels: [],
      blockedTotal: 0,
      blockedToday: 0,
      timeSavedSeconds: 0,
      lastResetDate: getTodayKey()
    },
    renderState
  );
};

loadAll();

chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName !== 'local') return;
  chrome.storage.local.get(
    {
      enabled: true,
      blockVideoAds: true,
      blockUiAds: true,
      autoSkipAds: true,
      skipSponsors: true,
      whitelistedChannels: [],
      blockedTotal: 0,
      blockedToday: 0,
      timeSavedSeconds: 0,
      lastResetDate: getTodayKey()
    },
    renderState
  );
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

toggleWhitelistBtn.addEventListener('click', () => {
  if (!currentChannel || !cachedState) return;
  const list = cachedState.whitelistedChannels || [];
  const exists = isWhitelisted(currentChannel, list);
  const next = exists
    ? list.filter((ch) => ch.id !== currentChannel.id && ch.name !== currentChannel.name)
    : [...list, currentChannel];
  chrome.storage.local.set({ whitelistedChannels: next });
});

resetStatsBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'RESET_STATS' });
});

reloadYtBtn.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeTab = tabs[0];
  if (activeTab?.id && activeTab.url?.includes('youtube.com')) {
    chrome.tabs.reload(activeTab.id);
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
  URL.revokeObjectURL(url);
});

importCfgBtn.addEventListener('click', () => {
  importFileEl.click();
});

importFileEl.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const update = {};
    for (const key of ['enabled', 'blockVideoAds', 'blockUiAds', 'autoSkipAds', 'skipSponsors']) {
      if (typeof parsed[key] === 'boolean') update[key] = parsed[key];
    }
    if (Array.isArray(parsed.whitelistedChannels)) {
      update.whitelistedChannels = parsed.whitelistedChannels.filter(
        (ch) => ch && typeof ch.id === 'string' && typeof ch.name === 'string'
      );
    }
    if (Object.keys(update).length > 0) {
      await chrome.storage.local.set(update);
    }
  } catch {
    // Ignore invalid JSON files
  } finally {
    importFileEl.value = '';
  }
});
