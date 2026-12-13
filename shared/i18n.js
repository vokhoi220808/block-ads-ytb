(() => {
  'use strict';

  const DEFAULT_SPONSOR_CATEGORIES = ['sponsor', 'selfpromo', 'interaction'];

  const ALL_SPONSOR_CATEGORIES = [
    { id: 'sponsor', color: '#10b981' },
    { id: 'selfpromo', color: '#f59e0b' },
    { id: 'interaction', color: '#a855f7' },
    { id: 'intro', color: '#06b6d4' },
    { id: 'outro', color: '#3b82f6' },
    { id: 'filler', color: '#ec4899' }
  ];

  const getTodayKey = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const getLast7DaysKeys = () => {
    const keys = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      keys.push(getTodayKey(d));
    }
    return keys;
  };

  const getDefaultSettings = () => ({
    enabled: true,
    lang: 'vi',
    blockVideoAds: true,
    blockUiAds: true,
    autoSkipAds: true,
    skipSponsors: true,
    sponsorCategories: [...DEFAULT_SPONSOR_CATEGORIES],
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
    statsByType: {
      video: 0,
      ui: 0,
      sponsor: 0,
      shorts: 0
    }
  });

  const TRANSLATIONS = {
    vi: {
      subtitle: 'v3.0 Pro • YouTube & YT Music',
      tabOverview: 'Tổng quan',
      tabProtection: 'Bảo vệ',
      tabChannels: 'Kênh & Dữ liệu',
      statusProtected: 'Đang bảo vệ toàn diện (Stealth)',
      statusPaused: 'Đã tạm dừng bảo vệ',
      statusWhitelisted: 'Đang cho phép quảng cáo trên kênh này',
      statToday: 'Hôm nay',
      statTotal: 'Tổng chặn',
      statSaved: 'Tiết kiệm',
      chartTitle: 'Hoạt động 7 ngày gần nhất',
      channelWatching: 'Kênh đang xem',
      whitelistAdd: 'Bỏ qua kênh',
      whitelistRemove: 'Chặn lại kênh',
      openDashboard: 'Mở bảng điều khiển',
      reloadYt: 'Tải lại YouTube',
      sectionCore: 'Chặn quảng cáo lõi',
      sectionExtras: 'Trải nghiệm nâng cao',
      optVideo: 'Chặn quảng cáo Video & Player',
      optSkip: 'Tự động tua & bấm Bỏ qua',
      optUi: 'Ẩn Banner, Feed & Shorts Ads',
      optSponsor: 'Bỏ qua đoạn tài trợ (SponsorBlock)',
      optConfirm: 'Tự tiếp tục khi hỏi "Vẫn đang xem?"',
      optHideShorts: 'Ẩn mục YouTube Shorts trên trang chủ',
      optHideEndCards: 'Ẩn thẻ đề xuất cuối video',
      optAutoQuality: 'Chất lượng video tự động',
      qualityOff: 'Mặc định (Tắt)',
      sectionSponsorCats: 'Phân loại SponsorBlock tự bỏ qua',
      cat_sponsor: 'Tài trợ',
      cat_selfpromo: 'Tự quảng bá',
      cat_interaction: 'Nhắc tương tác',
      cat_intro: 'Đoạn mở đầu',
      cat_outro: 'Đoạn kết thúc',
      cat_filler: 'Ngoài lề',
      sectionWhitelist: 'Danh sách kênh Whitelist',
      whitelistPlaceholder: 'Thêm kênh (vd: @TenKenh)...',
      addBtn: 'Thêm',
      whitelistEmpty: 'Chưa có kênh nào được bỏ qua.',
      exportBtn: 'Xuất JSON',
      importBtn: 'Nhập JSON',
      resetBtn: 'Đặt lại',
      resetConfirm: 'Xác nhận?',
      shortcutHint: 'Phím tắt bật/tắt nhanh:',
      noticeExported: 'Đã xuất tệp cấu hình yt-adshield-settings.json.',
      noticeImported: 'Đã nhập cài đặt thành công!',
      noticeInvalidFile: 'Tệp JSON không hợp lệ!',
      noticeNoValidKeys: 'Tệp không chứa cài đặt hợp lệ.',
      noticeReset: 'Đã đặt lại toàn bộ thống kê.',
      noticeDefaults: 'Đã khôi phục toàn bộ cài đặt mặc định.',
      typeVideo: 'Quảng cáo Video',
      typeUi: 'Banner & Feed',
      typeSponsor: 'SponsorBlock',
      typeShorts: 'Shorts Ads',
      navOverview: 'Tổng quan & Phân tích',
      navProtection: 'Bộ lọc & Trình phát',
      navWhitelist: 'Whitelist & SponsorBlock',
      navSystem: 'Hệ thống & Sao lưu',
      dashHeroTitle: 'Trung tâm điều khiển YT AdShield',
      dashHeroDesc: 'Quản lý các lớp chặn quảng cáo tàng hình, thống kê 7 ngày, phân loại SponsorBlock và chẩn đoán hệ thống.',
      diagTitle: 'Chẩn đoán hệ thống thời gian thực',
      diagDnr: 'Tầng mạng DNR Stealth',
      diagDnrOk: 'Đang hoạt động (200 OK Redirects)',
      diagDnrOff: 'Đã tắt',
      diagCache: 'Cache SponsorBlock trong RAM',
      diagVersion: 'Phiên bản lõi',
      diagActive: 'Trạng thái tổng',
      restoreDefaults: 'Khôi phục mặc định',
      breakdownTitle: 'Phân bổ quảng cáo đã chặn'
    },
    en: {
      subtitle: 'v3.0 Pro • YouTube & YT Music',
      tabOverview: 'Overview',
      tabProtection: 'Protection',
      tabChannels: 'Channels & Data',
      statusProtected: 'Full Stealth Protection Active',
      statusPaused: 'Protection Paused',
      statusWhitelisted: 'Ads allowed on this channel',
      statToday: 'Today',
      statTotal: 'Total Blocked',
      statSaved: 'Time Saved',
      chartTitle: 'Last 7 Days Activity',
      channelWatching: 'Current Channel',
      whitelistAdd: 'Whitelist',
      whitelistRemove: 'Re-enable Ads Block',
      openDashboard: 'Open Dashboard',
      reloadYt: 'Reload YouTube',
      sectionCore: 'Core Ad Blocking',
      sectionExtras: 'Enhanced Experience',
      optVideo: 'Block Video & Player Ads',
      optSkip: 'Auto Fast-Forward & Skip',
      optUi: 'Hide Banner, Feed & Shorts Ads',
      optSponsor: 'Skip Sponsored Segments (SponsorBlock)',
      optConfirm: 'Auto-Confirm "Still Watching?"',
      optHideShorts: 'Hide YouTube Shorts Shelves',
      optHideEndCards: 'Hide Video End-Screen Cards',
      optAutoQuality: 'Auto Video Quality',
      qualityOff: 'Default (Off)',
      sectionSponsorCats: 'SponsorBlock Categories',
      cat_sponsor: 'Sponsor',
      cat_selfpromo: 'Self-Promo',
      cat_interaction: 'Interaction',
      cat_intro: 'Intro',
      cat_outro: 'Outro',
      cat_filler: 'Filler',
      sectionWhitelist: 'Whitelisted Channels',
      whitelistPlaceholder: 'Add channel (e.g. @Handle)...',
      addBtn: 'Add',
      whitelistEmpty: 'No whitelisted channels yet.',
      exportBtn: 'Export JSON',
      importBtn: 'Import JSON',
      resetBtn: 'Reset Stats',
      resetConfirm: 'Confirm?',
      shortcutHint: 'Quick toggle shortcut:',
      noticeExported: 'Exported yt-adshield-settings.json.',
      noticeImported: 'Settings imported successfully!',
      noticeInvalidFile: 'Invalid JSON file!',
      noticeNoValidKeys: 'No valid settings found in file.',
      noticeReset: 'All statistics have been reset.',
      noticeDefaults: 'Restored all default settings.',
      typeVideo: 'Video Ads',
      typeUi: 'Banner & Feed',
      typeSponsor: 'SponsorBlock',
      typeShorts: 'Shorts Ads',
      navOverview: 'Overview & Analytics',
      navProtection: 'Filters & Player',
      navWhitelist: 'Whitelist & SponsorBlock',
      navSystem: 'System & Backup',
      dashHeroTitle: 'YT AdShield Control Center',
      dashHeroDesc: 'Manage stealth ad-blocking layers, 7-day analytics, SponsorBlock categories, and live engine diagnostics.',
      diagTitle: 'Live Engine Diagnostics',
      diagDnr: 'DNR Stealth Network Layer',
      diagDnrOk: 'Active (200 OK Redirects)',
      diagDnrOff: 'Disabled',
      diagCache: 'SponsorBlock RAM Cache',
      diagVersion: 'Engine Version',
      diagActive: 'Master Protection',
      restoreDefaults: 'Restore Defaults',
      breakdownTitle: 'Blocked Breakdown by Category'
    }
  };

  const formatDuration = (totalSec, lang = 'vi') => {
    const sec = Math.max(0, Math.round(totalSec || 0));
    if (sec < 60) return `${sec}s`;
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    const mUnit = lang === 'en' ? 'm' : 'p';
    const hUnit = lang === 'en' ? 'h' : 'g';
    if (mins < 60) return remSec > 0 ? `${mins}${mUnit} ${remSec}s` : `${mins}${mUnit}`;
    const hours = Math.floor(mins / 60);
    const remMin = mins % 60;
    return remMin > 0 ? `${hours}${hUnit} ${remMin}${mUnit}` : `${hours}${hUnit}`;
  };

  const dedupeChannels = (list) => {
    const seen = new Set();
    const result = [];
    if (!Array.isArray(list)) return result;
    for (const ch of list) {
      if (!ch || typeof ch.id !== 'string') continue;
      const key = ch.id.trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push({ id: key, name: (typeof ch.name === 'string' && ch.name.trim()) || key });
    }
    return result;
  };

  const t = (lang, key) => {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.vi;
    return dict[key] || TRANSLATIONS.vi[key] || key;
  };

  globalThis.YTAdShieldShared = {
    DEFAULT_SPONSOR_CATEGORIES,
    ALL_SPONSOR_CATEGORIES,
    TRANSLATIONS,
    getTodayKey,
    getLast7DaysKeys,
    getDefaultSettings,
    formatDuration,
    dedupeChannels,
    t
  };
})();
