# Novel Fever API local

API công khai: **https://novel.nexflow.click/api**  
Kiểm tra hoạt động: **https://novel.nexflow.click/api/health**  
API chỉ lắng nghe `127.0.0.1:8787`; Cloudflare Tunnel xuất bản HTTPS.

## Web đọc truyện

Web [Đọc Truyện](https://doctruyen.nexflow.click/) dùng các tệp trong [reader/web](reader/web). Bản này lấy một chương bằng `GET /api/reader/books/:book/chapters/:offset`, với vị trí bắt đầu từ 0. Phiên web tối đa 24 giờ, dùng cookie riêng cho `/api/reader/login`, `/api/reader/session`, `/api/reader/logout` và phần nghe. Ứng dụng điện thoại vẫn dùng Bearer.

Xem [báo cáo tối ưu, bảo mật và cách kiểm tra triển khai](../docs/review-web-2026-12-27.md). Sau khi khởi động lại dịch vụ, từ thư mục `server` chạy `node scripts/check-reader.mjs` để kiểm tra cả cổng 8787 và tên miền công khai.

## Dữ liệu và tài khoản

- Đọc trực tiếp `macthu.novels` và `macthu.chapters`. Dữ liệu crawler và [truyện nhập từ EPUB](../docs/import-epub.md) dùng chung hai bảng này.
- Các bảng `nf_*` lưu tài khoản, phiên đăng nhập, truyện đánh dấu, chương đang đọc, vị trí cuộn, bình luận, đánh giá và các tương tác.
- API dùng tài khoản MySQL riêng `novelfever`. Chức năng nhập EPUB được thêm quyền ghi các cột cần thiết trong `novels`, thêm và xóa chương trong `chapters`, đọc và tạo bản ghi sở hữu trong `nf_epub_books`. Không chạy API bằng MySQL root.
- Cột `nf_users.role` mặc định bằng 0. Chỉ giá trị 1 được quyền quản trị. Thay đổi quyền trực tiếp trong MySQL, độc lập với `isactive`. Tài khoản đã đăng nhập có thể nhập EPUB kể cả khi chưa được kích hoạt tính năng nghe.
- Mật khẩu băm bcrypt; token ngẫu nhiên chỉ lưu bản băm trong MySQL. Phiên truy cập có thời hạn 30 ngày, refresh token 90 ngày. App giữ phiên đăng nhập qua các lần mở; đăng nhập lại khi phiên hết hạn.
- Đăng ký tài khoản mới ngay trong màn hình đăng nhập của app. Tài khoản dịch vụ cũ không được chuyển sang.
- Đăng ký trả về ngay phiên đăng nhập. Khi đổi email qua `POST /account/security` hoặc xóa tài khoản qua `POST /auth/destroy`, gửi thêm `current_password` trong JSON. Đổi mật khẩu vẫn dùng `old_password` và `new_password`. Sau khi đổi email hoặc mật khẩu, chỉ phiên vừa thực hiện thay đổi được giữ lại.
- [Quyền nghe truyện](../docs/cit-voice.md#quyền-nghe-truyện) dùng cột `nf_users.isactive`. Trong phpMyAdmin, đặt `1` để bật nghe và `0` để tắt. Mọi API `/api/tts/*` yêu cầu phiên hợp lệ và quyền nghe. Quyền này độc lập với việc đọc văn bản.
- Mã truyện có dạng `macthu-book-1`, mã chương `macthu-chapter-1`, tránh trùng dữ liệu offline của dịch vụ cũ. Dữ liệu local của API cũ được giữ ở khóa lưu trữ cũ; bản app mới sử dụng các khóa `novelfever.macthu.v1.*`.
- Chương trả về `content_format: "plain"` và nội dung UTF-8. Danh sách chương phân trang, tối đa 1.000 chương/trang; app tải tiếp đến trang cuối.
- Từ bản 0.0.8, app và web gọi `GET /api/chapters?book_id=macthu-book-1&view=compact` để chỉ nhận một danh sách trong `data` kèm `pagination`. Nếu bỏ `view=compact`, API vẫn trả cả trường `chapters` cho bản cũ. Danh sách chương công khai có thể trễ tối đa 30 giây sau khi nhập dữ liệu mới.
- Danh sách truyện hỗ trợ `view=card` để trả metadata gọn, `description_preview` và `catalog_ttl_ms` còn lại; request cũ giữ nguyên cấu trúc và mô tả đầy đủ. Cache công khai tối đa 30 giây; dữ liệu tài khoản/tiến độ không dùng cache chung. Xem [kết quả tối ưu và vận hành](../docs/catalog-performance.md).
- Tiến độ được lưu khi đọc, khi rời màn hình và khi đưa app xuống nền. Các yêu cầu tải lên được tuần tự hóa. Tiến độ có thời gian cũ hơn không ghi đè tiến độ mới hơn; việc đánh dấu truyện không làm mất tiến độ.
- Khi có mạng trở lại, mở Tủ sách để đồng bộ các thay đổi đọc offline còn chờ. Thư viện lưu vào MySQL nên khởi động lại API hoặc Windows không làm mất dữ liệu.
- Lịch sử và tủ sách local tách theo tài khoản. Tiến độ đọc khi chưa đăng nhập được chuyển vào tài khoản khi đăng nhập; đăng xuất rồi đổi tài khoản không tự tải lịch sử của tài khoản trước sang tài khoản mới.

## Các chức năng

| Nhóm | API |
| --- | --- |
| Truyện | `GET /books`, `/books/:id`, `/books/suggests`, `/books/ranking`, `/topboxes`, `/genres`, `/tags`, `/books/options` |
| Chương | `GET /chapters?book_id=macthu-book-1&page=1&limit=1000`, `/chapters/:id`, `/chapter_detail?chapter_id=...` |
| Nhập EPUB | `POST /imports/epub`, `POST /imports/epub/:key/confirm`, `DELETE /imports/epub/:key` |
| Quản trị EPUB (`role = 1`) | `GET /admin/epubs`, `DELETE /admin/epubs/:bookId` kèm `revision` để xóa truyện tạo mới từ EPUB |
| Tài khoản | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/change-password`, `/auth/destroy` |
| Hồ sơ và phiên | `GET/PATCH /account`, `GET/PATCH /account/setting`, `POST /account/security`, `GET/DELETE /account/devices`, `GET /users/:id` |
| Tủ sách | `GET/POST/DELETE /bookmarks`, `/readings`, `/subscriptions`; `POST /unlocks` (chương local miễn phí) |
| Tương tác | `GET/POST /comments`, `/reviews`; `POST /likes`, `/translate_rate`, `/reports`, `/votes` |
| Hỗ trợ | `GET/POST /tickets`, `GET /faqs`, `/notifications`, `/chat/rooms`, `/init` |
| Điểm nội bộ | `GET /tasks`, `POST /my-tasks`, `GET /auth/balance`, `/auth/ballot`, `/account/transactions`; `POST /account/exchange-balance`, `/books/gifts/donate`; `GET /gifts`, `/books/ranks`, `/books/fans` |

Đường dẫn trong bảng tương đối với `/api`. Yêu cầu tài khoản dùng header `Authorization: Bearer <token>`. Không có API đăng nhập thay tài khoản khác.

Theo yêu cầu hiện tại, SMTP, đăng nhập Google/Facebook/Apple, thanh toán/VIP và mã đổi thưởng chưa được cấu hình. Các API này trả thông báo chưa khả dụng, không báo thành công giả. Tải tệp đính kèm và trao đổi tin nhắn giữa người dùng cũng chưa triển khai; danh sách phòng chat hiện trống. Xếp hạng hiện dùng số liệu tích lũy của máy chủ local.

## Tự chạy cùng Windows

Windows tự chạy `mysql`, `CITVoiceStudio` và `NovelFeverAPI` trước khi đăng nhập. Máy cần bật và có Internet để phục vụ qua Cloudflare Tunnel. Chạy `run.bat` ở thư mục dự án để cài hoặc khởi động lại các dịch vụ đang dừng. Chấp nhận yêu cầu quyền quản trị của Windows.

`NovelFeverAPI` dùng WinSW từ bản CIT tại `D:\cde\cit-voice-studio`. Script `deploy/supervise.ps1` giám sát Node và connector Cloudflare riêng của Novel Fever mỗi 5 giây. Khi CIT khởi động, script kiểm tra CUDA và yêu cầu nạp VieNeu Turbo GPU nếu CIT khởi động bằng CPU. Script nâng mức ưu tiên CPU từ `Normal` lên `AboveNormal` cho tiến trình Python của dịch vụ CIT đang nghe trên cổng 8001.

API tự [đọc thử để làm nóng GPU](../docs/cit-voice.md#chuẩn-bị-giọng-đọc-khi-khởi-động) sau khi CIT nạp xong mô hình. Đặt `CIT_VOICE_WARMUP=0` trong `server/.env` nếu muốn tắt đọc thử. Sau khi cập nhật mã hoặc cấu hình, chạy `Restart-Service NovelFeverAPI` trong PowerShell quản trị hoặc chờ lần khởi động máy tiếp theo. Giữ nguyên dịch vụ CIT đang chạy để dùng lại bộ nhớ đã cấp phát.

Kiểm tra trong PowerShell với quyền quản trị

```powershell
Get-Service mysql,CITVoiceStudio,NovelFeverAPI
Invoke-RestMethod http://127.0.0.1:8001/health
Invoke-RestMethod http://127.0.0.1:8001/api/gpu/memory
Get-Process -Id (Get-NetTCPConnection -LocalPort 8001 -State Listen).OwningProcess | Select-Object Id,PriorityClass
Invoke-RestMethod https://novel.nexflow.click/api/health
```

Xem PID trong `server/runtime/status.json` và nhật ký trong `server/runtime/*.log`.

Sau khi triển khai, xem [cách kiểm tra phiên bản API và kết quả rà soát](../docs/review-2026-12-27.md). Phản hồi thành công từ `/health` chỉ xác nhận dịch vụ còn hoạt động.

## Phát triển và kiểm tra

Để nâng cấp bản đang chạy lên 0.0.12, trong thư mục `server` dùng Node từ 20.19, chạy `npm ci` và `node scripts/enable-epub.mjs` trước khi khởi động lại dịch vụ. Lệnh này tạo view `nf_deletable_epubs` để giới hạn quyền xóa ở các truyện tạo mới từ EPUB. Xem [quyền quản trị, yêu cầu MySQL và bài kiểm tra riêng cho EPUB](../docs/import-epub.md).

Khi nâng cấp một cơ sở dữ liệu cũ, chạy `src/migrate.js` với tài khoản triển khai có quyền tạo và sửa bảng trước khi khởi động lại `NovelFeverAPI`. Nếu dùng phpMyAdmin và bảng `nf_users` chưa có cột `isactive`, có thể thêm riêng cột này bằng lệnh sau.

```sql
ALTER TABLE macthu.nf_users ADD COLUMN isactive BOOLEAN NOT NULL DEFAULT FALSE AFTER password_hash;
```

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

Android SDK đã cài tại `D:\Android\Sdk`, có `ANDROID_HOME`, `ANDROID_SDK_ROOT` và PATH người dùng. APK độc lập có tên theo phiên bản trong `android/app/build/distributions/` (package `com.macthucac.LVC`). Bản này gửi mã phiên khi nhập EPUB, tạo và tải giọng đọc, dùng khóa debug để chạy thử nội bộ, có sẵn JavaScript và không cần Metro.

Build/cài lại bằng `powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Install` tại thư mục dự án. Xem [hướng dẫn Android](../README.md) để thay cổng ADB của máy ảo.
