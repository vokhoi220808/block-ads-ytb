<div align="center">
  <img src="icons/icon128.png" alt="YT AdShield Logo" width="96" height="96" />
  <h1>YT AdShield</h1>
  <p><strong>Tiện ích mở rộng chặn quảng cáo YouTube &amp; YouTube Music chuẩn Manifest V3, tích hợp SponsorBlock</strong></p>

  <p>
    <a href="README.md"><strong>🇻🇳 Tiếng Việt (Chính)</strong></a> ·
    <a href="README.en.md">🇺🇸 English</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-ef4444?style=for-the-badge" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Version-3.0.0%20Pro-10b981?style=for-the-badge" alt="Version 3.0.0 Pro" />
    <img src="https://img.shields.io/badge/Browser-Chrome%20%7C%20Edge%20%7C%20Brave-3b82f6?style=for-the-badge" alt="Chromium Browsers" />
  </p>
</div>

---

## Mục lục

- [Giới thiệu](#giới-thiệu)
- [Kiến trúc đa tầng](#kiến-trúc-đa-tầng)
- [Tính năng nổi bật](#tính-năng-nổi-bật)
- [Cài đặt](#cài-đặt)
- [Hướng dẫn sử dụng](#hướng-dẫn-sử-dụng)
- [Cấu trúc mã nguồn](#cấu-trúc-mã-nguồn)
- [Quyền truy cập và Quyền riêng tư](#quyền-truy-cập-và-quyền-riêng-tư)
- [Lịch sử phiên bản](#lịch-sử-phiên-bản)
- [Khắc phục sự cố](#khắc-phục-sự-cố)
- [Đóng góp](#đóng-góp)

---

## Giới thiệu

**YT AdShield** là extension mã nguồn mở được xây dựng theo chuẩn **Manifest V3**, tập trung vào độ ổn định (không gây đen màn hình / crash trình phát), hiệu năng nhẹ và khả năng chặn quảng cáo toàn diện trên **YouTube** và **YouTube Music**. Extension hoạt động phối hợp ở 3 tầng (DNR, `MAIN` world, và Watchdog trình phát), đồng thời tích hợp **SponsorBlock** (có nút **Hoàn tác**) và tính năng tự động giữ phát khi YouTube hỏi *"Vẫn đang xem?"*.

## Kiến trúc đa tầng

```mermaid
flowchart LR
    A["Yêu cầu mạng YouTube"] --> B["Tầng 1: Declarative Net Request (rules/yt-ads.json)"]
    B -->|Chặn ad domains và telemetry| X["Đã chặn"]
    B -->|Dữ liệu video hợp lệ| C["Tầng 2: MAIN World Interceptor (page-interceptor.js)"]
    C -->|Lọc ytInitial, fetch, XHR và sendBeacon| D["Tầng 3: Player Watchdog và DOM (ad-blocker.js)"]
    D -->|Bỏ qua quảng cáo, Shorts và hộp thoại chờ| E["Trình phát mượt, không lỗi đen"]
    F["SponsorBlock API (sponsor.ajay.app)"] -->|Mốc thời gian tài trợ| D
```

## Tính năng nổi bật

| Nhóm tính năng | Mô tả chi tiết |
| :--- | :--- |
| **Chặn tàng hình tầng mạng (DNR Stealth)** | Thay vì trả lỗi `ERR_BLOCKED_BY_CLIENT` dễ bị YouTube phát hiện và bóp tốc độ tải video, extension chuyển hướng các script/probe mồi (`ad_status.js`, `adsbygoogle.js`, `doubleclick/pagead/id`, `googlesyndication`, `adservice`) sang stub nội bộ `200 OK` (`stubs/`) trong 0ms. |
| **Chống phát hiện &amp; Lọc tầng `MAIN`** | Cấp sẵn `window.google_ad_status = 1`, ngụy trang `Function.prototype.toString` về `[native code]`, và xóa khóa tùy chọn `adPlacements`, `playerAds`, `adSlots` qua `ytInitialPlayerResponse`, `ytInitialData`, `JSON.parse` (`/youtubei/v1/watch` `multipart/mixed`), `Response.prototype.json`, `XMLHttpRequest` mà vẫn giữ nguyên `streamingData`, `playbackTracking` và `playerConfig`. |
| **Watchdog trình phát an toàn** | Quan sát riêng `#movie_player` (không làm lag DOM); ưu tiên bấm nút Skip, chỉ tua/tăng tốc khi buffer MSE đã sẵn sàng (`readyState >= 2`), và luôn khôi phục nguyên trạng âm lượng/tốc độ gốc khi hết quảng cáo. |
| **Dọn giao diện, Shorts &amp; YT Music** | Ẩn banner, quảng cáo bảng tin bằng CSS class đảo ngược được (`.yt-adshield-hidden`, kèm thẻ cha tránh tạo ô trống), tự lướt qua reel quảng cáo trên YouTube Shorts và ẩn banner quảng bá trên YouTube Music. |
| **Vượt cảnh báo AdBlock** | Tự động gỡ hộp thoại `ytd-enforcement-message-view-model` và phát tiếp video nếu bị tạm dừng. |
| **SponsorBlock 6 nhóm &amp; Hoàn tác** | Cho phép bật/tắt độc lập 6 phân loại (`Tài trợ`, `Tự quảng bá`, `Nhắc tương tác`, `Mở đầu`, `Kết thúc`, `Ngoài lề`) trên cả Video &amp; Shorts, đánh dấu màu tương ứng trên thanh tiến trình và có nút **Hoàn tác** ngay trên player. |
| **Giao diện Pro 3 tab &amp; Dashboard toàn trang** | Popup 3 tab (*Tổng quan*, *Bảo vệ*, *Kênh &amp; Dữ liệu*) kèm biểu đồ hoạt động **7 ngày**, công tắc chuyển ngôn ngữ **VI / EN**, và trang **Bảng điều khiển (`options.html`)** có phân bổ chi tiết &amp; chẩn đoán DNR/Cache thời gian thực. |
| **Tiện ích nâng cao cho người xem** | Tự xác nhận hộp thoại *"Vẫn đang xem?"*, tùy chọn **Auto HD** (`1080p` / `2K` / `4K`), **Ẩn kệ YouTube Shorts** khỏi trang chủ/sidebar và **Ẩn thẻ đề xuất cuối video**. |
| **Whitelist &amp; Sao lưu JSON** | Nhận diện kênh trên Video, Trang kênh, YouTube Shorts và YouTube Music hoặc thêm thủ công `@handle`; hỗ trợ **Xuất / Nhập** toàn bộ cấu hình (`yt-adshield-settings.json`) và khôi phục mặc định. |
| **Thống kê &amp; Phím tắt** | Ghi nhận đồng bộ qua hàng đợi chống ghi đè giữa nhiều tab (lượt chặn hôm nay, tổng lượt chặn, thời gian ước tính tiết kiệm); bật/tắt nhanh bằng `Alt + Shift + A`. |

## Cài đặt

> Extension được cài trực tiếp dưới dạng **Load unpacked** trong vài bước:

1. Tải mã nguồn về máy:
   ```bash
   git clone https://github.com/vokhoi220808/block-ads-ytb.git
   ```
   *(Hoặc tải tệp ZIP từ GitHub và giải nén)*
2. Mở trình duyệt nhân Chromium (**Chrome**, **Edge**, **Brave**, **Cốc Cốc**) và truy cập:
   - Chrome / Brave: `chrome://extensions`
   - Microsoft Edge: `edge://extensions`
3. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển).
4. Nhấn **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục `block-ads-ytb`.
5. Mở hoặc tải lại cứng tab YouTube / YouTube Music (`Ctrl + F5`) để bắt đầu sử dụng.

## Hướng dẫn sử dụng

- **Bật / Tắt nhanh**: Bấm vào biểu tượng YT AdShield trên thanh công cụ hoặc nhấn tổ hợp phím **`Alt + Shift + A`**.
- **Tùy chỉnh từng lớp bảo vệ**: Mở popup để bật/tắt riêng 5 mục:
  1. *Chặn quảng cáo Video & Player*
  2. *Tự động tua & bấm Bỏ qua*
  3. *Ẩn Banner, Feed & Shorts Ads*
  4. *Bỏ qua đoạn tài trợ (SponsorBlock)*
  5. *Tự tiếp tục khi hỏi "Vẫn đang xem?"*
- **Hoàn tác SponsorBlock**: Khi thông báo đã bỏ qua đoạn tài trợ hiện ở góc trên bên phải player, bấm **Hoàn tác** để quay lại đầu đoạn đó ngay lập tức.
- **Ủng hộ kênh yêu thích**: Khi đang xem video, Shorts, trang kênh hoặc YouTube Music, mở popup và nhấn **Bỏ qua kênh** để thêm vào danh sách whitelist.
- **Sao lưu / Khôi phục**: Dùng nút **Xuất** / **Nhập** ở cuối popup để lưu hoặc chuyển cài đặt sang máy khác.

## Cấu trúc mã nguồn

```text
block-ads-ytb/
├── manifest.json               # Cấu hình tiện ích chuẩn Manifest V3
├── background.js               # Service worker: đồng bộ DNR, hàng đợi thống kê, cache SponsorBlock, phím tắt
├── popup.html / popup.css / popup.js     # Giao diện popup Pro 3 tab + biểu đồ 7 ngày
├── options.html / options.css / options.js # Bảng điều khiển toàn trang, phân tích & chẩn đoán hệ thống
├── shared/
│   └── i18n.js                           # Hệ thống song ngữ VI / EN và schema cài đặt dùng chung
├── content/
│   ├── page-interceptor.js     # MAIN world: lọc ytInitial*, raw_player_response, fetch, XHR, sendBeacon
│   └── ad-blocker.js           # Isolated world: player watchdog, DOM/Shorts, SponsorBlock + Undo, idle-confirm
├── rules/
│   └── yt-ads.json             # Bộ quy tắc DNR chuyển hướng tàng hình 200 OK + chặn mạng
├── stubs/
│   ├── ad_status.js            # Stub nội bộ đặt window.google_ad_status = 1
│   ├── noop.js                 # Stub JS rỗng chống lỗi script.onerror
│   └── empty.json              # Stub JSON rỗng cho probe DCLKSTAT / telemetry
├── styles/
│   └── hide-ads.css            # CSS ẩn quảng cáo (.yt-adshield-hidden), toast + Undo, vạch SponsorBlock
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── README.md                   # Tài liệu tiếng Việt (Chính)
└── README.en.md                # English documentation
```

## Quyền truy cập và Quyền riêng tư

| Quyền | Mục đích sử dụng |
| :--- | :--- |
| `storage` | Lưu cài đặt, thống kê lượt chặn, thời gian tiết kiệm và danh sách kênh whitelist cục bộ (`chrome.storage.local`). |
| `declarativeNetRequest` | Chặn các request quảng cáo ở tầng mạng trực tiếp qua nhân trình duyệt. |
| `activeTab` | Chỉ đọc thông tin tab YouTube hiện tại khi bạn mở popup để tải lại tab hoặc thêm kênh vào whitelist. |

- **Kết nối bên ngoài**: Extension chỉ gửi yêu cầu tới `https://sponsor.ajay.app` (khi bật **SponsorBlock**) kèm `videoID` công khai để lấy mốc thời gian đoạn tài trợ.
- **Không thu thập dữ liệu**: Không theo dõi, không lưu lịch sử xem và không gửi bất kỳ dữ liệu cá nhân nào ra ngoài.

## Lịch sử phiên bản

- **v3.0.0 Pro**: Lột xác giao diện thương mại 3 tab + trang **Bảng điều khiển toàn trang (`options.html`)**, biểu đồ hoạt động **7 ngày** &amp; phân bổ theo loại quảng cáo, chuyển đổi ngôn ngữ **VI / EN** tức thì, chẩn đoán hệ thống thời gian thực, tùy chọn **6 nhóm SponsorBlock**, **Auto HD** (`1080p`/`2K`/`4K`), **Ẩn mục YouTube Shorts**, **Ẩn thẻ đề xuất cuối video** và thêm kênh Whitelist thủ công.
- **v2.0.0**: Khắc phục tình trạng load video chậm và popup *"Bạn đang gặp sự cố gián đoạn?"* (`#check_ad_blockers`) bằng cơ chế **DNR Stealth Redirect** (`stubs/ad_status.js`, `noop.js`, `empty.json` trả về `200 OK` thay vì lỗi mạng), đặt `window.google_ad_status = 1`, ngụy trang `Function.prototype.toString` thành `[native code]`, ẩn sạch thanh thông báo gián đoạn và gộp quét DOM thành 1 truy vấn duy nhất.
- **v1.9.0**: Chặn tận gốc quảng cáo & màn hình End-Card (Action Interstitial) ngay trên endpoint `/youtubei/v1/watch` (`multipart/mixed`) bằng cơ chế `json-prune` siêu nhẹ ($O(1)$) trên `JSON.parse` + `Response.prototype.json` (xóa hẳn khóa `adPlacements`, `playerAds`, `adSlots` thay vì để mảng rỗng `[]` vốn mang giá trị truthy), tránh hoàn toàn màn hình End-Card kiểm tra `event.isTrusted`.
- **v1.8.0**: Sửa thứ tự chặn `XMLHttpRequest` (chạy trước callback của YouTube khi chuyển video SPA), hỗ trợ JSON tiền tố XSSI `)]}'` và mảng `pbj=1`; bổ sung phát hiện và bấm tự động màn hình thẻ kết thúc quảng cáo (**Action Interstitial** / nút **"Bỏ qua >|"**) bằng `querySelectorAll` + nhận diện chữ và quan sát trực tiếp `.ytp-ad-module`.
- **v1.7.0**: Rà soát và sửa lỗi iframe/whitelist, chống race condition thống kê đa tab, chuyển ẩn DOM sang class đảo ngược được; bổ sung nút **Hoàn tác** SponsorBlock, hỗ trợ SponsorBlock cho Shorts, nhận diện kênh trên Shorts/YT Music, và tự động xác nhận hộp thoại *"Vẫn đang xem?"*.
- **v1.6.0**: Sửa triệt để lỗi màn hình đen & crash trình phát (bỏ ẩn `<video>`, kiểm tra buffer MSE trước khi tua, bảo toàn `streamingData`/`playbackTracking`/`playerConfig`, tối ưu observer).
- **v1.5.0**: Thiết kế lại bộ icon gradient sắc nét, mở rộng bộ lọc quảng cáo & tài liệu song ngữ.
- **v1.0.0 – v1.4.0**: Phiên bản đầu tiên, thêm whitelist kênh, SponsorBlock + vạch đánh dấu tiến trình, thống kê thời gian tiết kiệm và sao lưu JSON.

## Khắc phục sự cố

- **Vẫn thấy quảng cáo sau khi cập nhật / cài đặt**: Vào `chrome://extensions` bấm **Reload** trên thẻ **YT AdShield**, sau đó nhấn **`Ctrl + F5`** trên tab YouTube để nạp lại script từ đầu.
- **Trình phát báo lỗi chặn quảng cáo**: Đảm bảo không bật song song nhiều extension chặn quảng cáo YouTube khác gây xung đột, sau đó tải lại trang.

## Đóng góp

Mọi đóng góp (Pull Request, báo lỗi Issue, đề xuất cải tiến) đều được hoan nghênh:

1. Fork repository này.
2. Tạo nhánh tính năng mới (`git checkout -b feat/ten-tinh-nang`).
3. Commit thay đổi và gửi Pull Request kèm mô tả rõ ràng.
