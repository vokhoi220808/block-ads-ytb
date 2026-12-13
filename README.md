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
    <img src="https://img.shields.io/badge/Version-1.7.0-10b981?style=for-the-badge" alt="Version 1.7.0" />
    <img src="https://img.shields.io/badge/Browser-Chrome%20%7C%20Edge%20%7C%20Brave-3b82f6?style=for-the-badge" alt="Chromium Browsers" />
  </p>
</div>

---

## Mục lục

- [Giới thiệu](#-giới-thiệu)
- [Kiến trúc đa tầng](#-kiến-trúc-đa-tầng)
- [Tính năng nổi bật](#-tính-năng-nổi-bật)
- [Cài đặt](#-cài-đặt)
- [Hướng dẫn sử dụng](#-hướng-dẫn-sử-dụng)
- [Cấu trúc mã nguồn](#-cấu-trúc-mã-nguồn)
- [Quyền truy cập &amp; Quyền riêng tư](#-quyền-truy-cập--quyền-riêng-tư)
- [Khắc phục sự cố](#-khắc-phục-sự-cố)
- [Đóng góp](#-đóng-góp)

---

## Giới thiệu

**YT AdShield** là extension mã nguồn mở được xây dựng theo chuẩn **Manifest V3**, tập trung vào hiệu năng nhẹ và khả năng chặn quảng cáo triệt để trên **YouTube** và **YouTube Music**. Thay vì chỉ ẩn giao diện bằng CSS, YT AdShield can thiệp từ tầng mạng, tầng dữ liệu API của trình phát, đến vòng lặp giám sát trình phát và tích hợp **SponsorBlock** để bỏ qua cả các đoạn quảng cáo do creator tự đọc trong video.

## Kiến trúc đa tầng

```mermaid
flowchart LR
    A["Yêu cầu mạng YouTube"] --> B["Tầng 1: Declarative Net Request\n(rules/yt-ads.json)"]
    B -->|Chặn ad endpoints &amp; telemetry| X["Đã chặn"]
    B -->|Dữ liệu video hợp lệ| C["Tầng 2: MAIN World Interceptor\n(content/page-interceptor.js)"]
    C -->|Lọc JSON.parse / Response / XHR / Beacon| D["Tầng 3: Watchdog &amp; DOM\n(content/ad-blocker.js)"]
    D -->|Tua quảng cáo + Ẩn banner/Shorts| E["Trình phát sạch"]
    F["SponsorBlock API\n(sponsor.ajay.app)"] -->|Mốc thời gian tài trợ| D
```

## Tính năng nổi bật

| Nhóm tính năng | Mô tả chi tiết |
| :--- | :--- |
| **Chặn tầng mạng (DNR)** | Chặn an toàn các domain/telemetry quảng cáo (`doubleclick.net`, `googlesyndication.com`, `googleadservices.com`, `adservice.google.com`, `google.com/pagead/`, `/api/stats/ads`, `qoe/watchtime/delayplay?adformat=`) mà không làm crash luồng phát video. |
| **Lọc dữ liệu tầng `MAIN`** | Làm rỗng mảng `adPlacements`, `playerAds`, `adSlots` và lọc thẻ quảng cáo/cảnh báo AdBlock từ `ytInitialPlayerResponse`, `ytInitialData`, `fetch` (`/youtubei/v1/player`, `ad_break`, `next`, `browse`, `search`) và `XMLHttpRequest` mà vẫn giữ nguyên `streamingData`, `playbackTracking` và `playerConfig`. |
| **Watchdog trình phát an toàn** | Quan sát riêng `#movie_player` (không làm lag DOM); ưu tiên bấm nút Skip, chỉ tua/tăng tốc khi buffer MSE đã sẵn sàng (`readyState >= 2`), và luôn khôi phục âm lượng/tốc độ gốc ngay khi hết quảng cáo. |
| **Dọn giao diện &amp; Shorts / YT Music** | Ẩn banner, quảng cáo bảng tin (kèm thẻ cha để không tạo ô trống), tự lướt qua reel quảng cáo trên YouTube Shorts và ẩn banner quảng bá trên YouTube Music. |
| **Vượt cảnh báo AdBlock** | Tự động gỡ hộp thoại `ytd-enforcement-message-view-model` và tiếp tục phát video nếu bị tạm dừng. |
| **SponsorBlock &amp; Hoàn tác** | Tự động bỏ qua đoạn `sponsor`, `selfpromo`, `interaction` trên cả video thường lẫn YouTube Shorts; gộp đoạn liền kề, đánh dấu màu trên thanh tiến trình và có nút **Hoàn tác** ngay trên thông báo player. |
| **Tự động giữ phát liên tục** | Tự động bấm xác nhận hộp thoại *"Video đã tạm dừng. Tiếp tục xem?"* trên YouTube và YouTube Music để nghe nhạc/xem playlist không bị gián đoạn. |
| **Whitelist &amp; Sao lưu JSON** | Nhận diện kênh trên Video, Trang kênh, Shorts và YouTube Music để bỏ qua chỉ với 1 bấm; hỗ trợ **Xuất / Nhập** cấu hình (`yt-adshield-settings.json`) kèm thông báo trạng thái. |
| **Thống kê &amp; Phím tắt** | Theo dõi số quảng cáo chặn hôm nay, tổng số đã chặn, thời gian ước tính tiết kiệm được; bật/tắt nhanh bằng `Alt + Shift + A`. |

## Cài đặt

> Extension chưa phát hành lên Chrome Web Store, bạn có thể cài đặt trực tiếp dưới dạng **Load unpacked** trong vài bước:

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
5. Mở hoặc tải lại tab YouTube / YouTube Music để bắt đầu sử dụng.

## Hướng dẫn sử dụng

- **Bật / Tắt nhanh**: Bấm vào biểu tượng YT AdShield trên thanh công cụ hoặc nhấn tổ hợp phím **`Alt + Shift + A`**.
- **Tùy chỉnh từng lớp chặn**: Mở popup để bật/tắt riêng *Quảng cáo Video & Player*, *Tự động tua & bấm Bỏ qua*, *Banner/Feed/Shorts*, và *SponsorBlock*.
- **Ủng hộ kênh yêu thích**: Khi đang xem video hoặc trang kênh, mở popup và nhấn **Bỏ qua kênh** để thêm vào danh sách whitelist.
- **Sao lưu cấu hình**: Dùng nút **Xuất** / **Nhập** ở cuối popup để lưu hoặc chuyển cài đặt sang máy khác.

## Cấu trúc mã nguồn

```text
block-ads-ytb/
├── manifest.json               # Cấu hình tiện ích chuẩn Manifest V3
├── background.js               # Service worker: đồng bộ DNR, thống kê, cache SponsorBlock, phím tắt
├── popup.html                  # Giao diện popup chính
├── popup.css                   # Giao diện dark-mode cho popup
├── popup.js                    # Logic popup: tùy chọn, whitelist, xuất/nhập JSON
├── content/
│   ├── page-interceptor.js     # Can thiệp MAIN world: JSON.parse, Response, XHR, sendBeacon, skipAd
│   └── ad-blocker.js           # Isolated world: watchdog trình phát, DOM/Shorts, SponsorBlock, toast
├── rules/
│   └── yt-ads.json             # Bộ quy tắc chặn mạng Declarative Net Request
├── styles/
│   └── hide-ads.css            # CSS ẩn quảng cáo, toast thông báo và vạch SponsorBlock
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── README.md                   # Tài liệu tiếng Việt (Chính)
└── README.en.md                # English documentation
```

## Quyền truy cập &amp; Quyền riêng tư

| Quyền | Mục đích sử dụng |
| :--- | :--- |
| `storage` | Lưu cài đặt, thống kê lượt chặn, thời gian tiết kiệm và danh sách kênh whitelist cục bộ (`chrome.storage.local`). |
| `declarativeNetRequest` | Chặn các request quảng cáo ở tầng mạng trực tiếp qua nhân trình duyệt. |
| `activeTab` | Chỉ đọc thông tin tab YouTube hiện tại khi bạn mở popup để tải lại tab hoặc thêm kênh vào whitelist. |

- **Kết nối bên ngoài**: Extension chỉ gửi yêu cầu tới `https://sponsor.ajay.app` (khi bật **SponsorBlock**) kèm `videoID` công khai để lấy mốc thời gian đoạn tài trợ.
- **Không thu thập dữ liệu**: Không theo dõi, không lưu lịch sử xem, và không gửi bất kỳ dữ liệu cá nhân nào ra ngoài.

## Khắc phục sự cố

- **Vẫn thấy quảng cáo sau khi cài đặt**: Hãy nhấn nút **Tải lại** trên tab YouTube (hoặc nút **Reload** trong `chrome://extensions`) để `page-interceptor.js` được nạp trước khi trang khởi tạo.
- **Trình phát báo lỗi chặn quảng cáo**: Đảm bảo bạn không bật đồng thời nhiều extension chặn quảng cáo khác xung đột với nhau, sau đó tải lại trang.

## Đóng góp

Mọi đóng góp (Pull Request, báo lỗi Issue, đề xuất selector/endpoint mới) đều được hoan nghênh:

1. Fork repository này.
2. Tạo nhánh tính năng mới (`git checkout -b feat/ten-tinh-nang`).
3. Commit thay đổi và gửi Pull Request kèm mô tả rõ ràng.
