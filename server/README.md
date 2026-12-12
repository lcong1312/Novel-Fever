# Novel Fever API local

API công khai: **https://novel.nexflow.click/api**  
Kiểm tra hoạt động: **https://novel.nexflow.click/api/health**  
API chỉ lắng nghe `127.0.0.1:8787`; Cloudflare Tunnel xuất bản HTTPS.

## Dữ liệu và tài khoản

- Đọc trực tiếp `macthu.novels` và `macthu.chapters`. Dữ liệu crawler nhập tiếp sẽ xuất hiện tự động. Không thay đổi hai bảng nguồn.
- Các bảng `nf_*` lưu tài khoản, phiên đăng nhập, truyện đánh dấu, chương đang đọc, vị trí cuộn, bình luận, đánh giá và các tương tác.
- API sử dụng tài khoản MySQL riêng `novelfever`, chỉ có quyền SELECT ở hai bảng nguồn và quyền đọc/ghi ở các bảng ứng dụng. Không chạy API bằng MySQL root.
- Mật khẩu băm bcrypt; token ngẫu nhiên chỉ lưu bản băm trong MySQL. Phiên truy cập có thời hạn 30 ngày, refresh token 90 ngày. App giữ phiên đăng nhập qua các lần mở; đăng nhập lại khi phiên hết hạn.
- Đăng ký tài khoản mới ngay trong màn hình đăng nhập của app. Tài khoản dịch vụ cũ không được chuyển sang.
- Mã truyện có dạng `macthu-book-1`, mã chương `macthu-chapter-1`, tránh trùng dữ liệu offline của dịch vụ cũ. Dữ liệu local của API cũ được giữ ở khóa lưu trữ cũ; bản app mới sử dụng các khóa `novelfever.macthu.v1.*`.
- Chương trả về `content_format: "plain"` và nội dung UTF-8. Danh sách chương phân trang, tối đa 1.000 chương/trang; app tải tiếp đến trang cuối.
- Danh sách truyện hỗ trợ `view=card` để trả metadata gọn, `description_preview` và `catalog_ttl_ms` còn lại; request cũ giữ nguyên cấu trúc và mô tả đầy đủ. Cache công khai tối đa 30 giây; dữ liệu tài khoản/tiến độ không dùng cache chung. Xem [kết quả tối ưu và vận hành](../docs/catalog-performance.md).
- Tiến độ được lưu khi đọc, khi rời màn hình và khi đưa app xuống nền. Các yêu cầu tải lên được tuần tự hóa. Tiến độ có thời gian cũ hơn không ghi đè tiến độ mới hơn; việc đánh dấu truyện không làm mất tiến độ.
- Khi có mạng trở lại, mở Tủ sách để đồng bộ các thay đổi đọc offline còn chờ. Thư viện lưu vào MySQL nên khởi động lại API hoặc Windows không làm mất dữ liệu.
- Lịch sử và tủ sách local tách theo tài khoản. Tiến độ đọc khi chưa đăng nhập được chuyển vào tài khoản khi đăng nhập; đăng xuất rồi đổi tài khoản không tự tải lịch sử của tài khoản trước sang tài khoản mới.

## Các chức năng

| Nhóm | API |
| --- | --- |
| Truyện | `GET /books`, `/books/:id`, `/books/suggests`, `/books/ranking`, `/topboxes`, `/genres`, `/tags`, `/books/options` |
| Chương | `GET /chapters?book_id=macthu-book-1&page=1&limit=1000`, `/chapters/:id`, `/chapter_detail?chapter_id=...` |
| Tài khoản | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/change-password`, `/auth/destroy` |
| Hồ sơ và phiên | `GET/PATCH /account`, `GET/PATCH /account/setting`, `POST /account/security`, `GET/DELETE /account/devices`, `GET /users/:id` |
| Tủ sách | `GET/POST/DELETE /bookmarks`, `/readings`, `/subscriptions`; `POST /unlocks` (chương local miễn phí) |
| Tương tác | `GET/POST /comments`, `/reviews`; `POST /likes`, `/translate_rate`, `/reports`, `/votes` |
| Hỗ trợ | `GET/POST /tickets`, `GET /faqs`, `/notifications`, `/chat/rooms`, `/init` |
| Điểm nội bộ | `GET /tasks`, `POST /my-tasks`, `GET /auth/balance`, `/auth/ballot`, `/account/transactions`; `POST /account/exchange-balance`, `/books/gifts/donate`; `GET /gifts`, `/books/ranks`, `/books/fans` |

Đường dẫn trong bảng tương đối với `/api`. Yêu cầu tài khoản dùng header `Authorization: Bearer <token>`. Không có API đăng nhập thay tài khoản khác.

Theo yêu cầu hiện tại, SMTP, đăng nhập Google/Facebook/Apple, thanh toán/VIP và mã đổi thưởng chưa được cấu hình. Các API này trả thông báo chưa khả dụng, không báo thành công giả. Tải tệp đính kèm và trao đổi tin nhắn giữa người dùng cũng chưa triển khai; danh sách phòng chat hiện trống. Xếp hạng hiện dùng số liệu tích lũy của máy chủ local.

## Tự chạy cùng Windows

Đã cài Scheduled Task **NovelFever-API**:

- Trigger: **At startup**, chạy dưới **SYSTEM**, không cần đăng nhập Windows.
- MySQL được đặt **Automatic**.
- Chạy `deploy/supervise.ps1` để giám sát Node và connector Cloudflare riêng `novel-fever`.
- Mỗi 5 giây kiểm tra hai tiến trình và chạy lại tiến trình đã thoát. Windows cũng chạy lại tác vụ nếu supervisor bị lỗi.
- Không thay đổi dịch vụ Cloudflare đang phục vụ các domain khác.
- Trạng thái: `runtime/status.json`, kết quả cài đặt: `runtime/startup-install.json`.
- Log: `runtime/api.out.log`, `runtime/api.err.log`, `runtime/tunnel.err.log`, `runtime/supervisor.err.log`.

Máy cần bật và có kết nối Internet để domain phục vụ được. Không thực hiện reboot toàn máy trong quá trình triển khai.

Lệnh quản trị (PowerShell **Run as administrator**, chạy tại thư mục dự án):

```powershell
Get-ScheduledTask -TaskName NovelFever-API
Get-ScheduledTaskInfo -TaskName NovelFever-API
```

Để cập nhật mã API, đóng toàn bộ tiến trình của tác vụ rồi khởi động lại:

```powershell
$runtime = Get-Content server/runtime/status.json -Raw | ConvertFrom-Json
Stop-ScheduledTask -TaskName NovelFever-API
# Xác nhận các PID vẫn thuộc đúng Node/cloudflared của Novel Fever trước khi dừng.
Get-Process -Id $runtime.apiPid,$runtime.tunnelPid -ErrorAction SilentlyContinue
Stop-Process -Id $runtime.apiPid,$runtime.tunnelPid -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName NovelFever-API
```

## Phát triển và kiểm tra

```powershell
cd server
npm ci
npm test
# Kiểm thử các chức năng tương tự qua HTTPS công khai:
$env:TEST_API_URL='https://novel.nexflow.click/api'
npm test
```

Kiểm thử tạo tài khoản tạm và tự xóa sau khi hoàn thành. Không xóa truyện/chương nguồn. Kiểm thử khởi động lại chỉ dừng tiến trình test riêng trên cổng 18787, không dừng API công khai.

Thiết lập trên máy khác: cài MySQL/Node/cloudflared, nhập dữ liệu nguồn, chạy `scripts/provision-local.mjs` bằng tài khoản MySQL quản trị phù hợp, tạo tunnel rồi chạy `deploy/prepare-local.ps1` với ID tunnel của máy đó. Cuối cùng chạy `deploy/install-startup.ps1` bằng quyền quản trị Windows. File provision hiện dành cho MySQL XAMPP local của máy này; sửa kết nối quản trị trước khi dùng ở nơi khác.

Không commit `.env`, `runtime/`, `deploy/local-config.json`, token hoặc credentials Cloudflare. Cần sao lưu toàn bộ DB `macthu` để giữ cả tài khoản lẫn thư viện.

## Bản app

Mã nguồn app đã chuyển hoàn toàn sang API mới; phần chat không còn gọi domain cũ. Đã kiểm tra TypeScript, Jest và tạo được bundle Android production.

Android SDK đã cài tại `D:\Android\Sdk`, có `ANDROID_HOME`, `ANDROID_SDK_ROOT` và PATH người dùng. APK độc lập đã build và cài vào MuMu: `android/app/build/outputs/apk/standalone/app-standalone.apk` (package `com.macthucac.LVC`, bản `0.0.1-standalone`). Đã mở và kiểm tra danh sách truyện, mục lục cùng nội dung chương qua API mới. Bản này dùng khóa debug để chạy thử local, có sẵn JavaScript và không cần Metro.

Build/cài lại bằng `powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Install` tại thư mục dự án. Xem [hướng dẫn Android](../README.md) để thay cổng ADB của máy ảo.
