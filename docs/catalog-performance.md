# Tối ưu danh mục truyện — 12/12/2026

## Kết quả

DB đang có hơn 940 truyện, gần một triệu chương; dữ liệu chương khoảng 17 GB. Trước thay đổi, API Đề cử mất khoảng 5.293 ms qua HTTPS, và Khám Phá chờ cả ba API trước khi cập nhật giao diện.

Sau triển khai, đo trên cùng máy và domain `https://novel.nexflow.click/api`:

| Luồng | Local lượt đầu quan sát | Local P95 dùng cache, 10 mẫu | HTTPS lượt đầu quan sát | HTTPS P95 dùng cache, 5 mẫu |
| --- | ---: | ---: | ---: | ---: |
| Mới nhất, 20 truyện | 82 ms | 4 ms | 430 ms | 406 ms |
| Đề cử, 6 truyện | 8 ms | 2 ms | 157 ms | 445 ms |
| Banner, 9 truyện | 7 ms | 2 ms | 132 ms | 407 ms |
| Xếp hạng lượt xem | 93 ms | 2 ms | 451 ms | 793 ms |
| Sắp xếp số chương | 2.634 ms | 2 ms | 205 ms | 1.673 ms |
| Tìm kiếm | 40 ms | 4 ms | 496 ms | 580 ms |

Năm request đồng thời dùng cache: local tối đa 5–9 ms; HTTPS tối đa 165–1.409 ms tùy luồng. Ba khu vực Khám Phá ban đầu tổng khoảng 36 KB JSON, khoảng 11 KB gzip; trước đó khoảng 101 KB JSON. Mục sắp xếp theo số chương phải tạo bản tổng hợp ở lượt đầu (khoảng 2,6 giây trong lần đo này); HTTPS có dao động, P95 của mục này là 1,673 giây. Đây là phép đo sau khi vùng đệm DB đã ổn định, không phải cam kết thời gian trên mọi mạng hoặc điện thoại.

Kết quả máy đọc được: `server/runtime/benchmark-catalog-local.json` và `server/runtime/benchmark-catalog-https.json` (không commit).

Kiểm tra thêm qua HTTPS sau 0/16/32 giây đều HTTP 200: TTL còn lại lần lượt khoảng 29,9/12,1/29,9 giây, xác nhận dữ liệu được tải mới khi hết hạn. Thời gian mạng trong ba lượt này là 1.127/1.924/408 ms, cho thấy vẫn có dao động ngoài thời gian xử lý tại máy chủ. Kết quả: `server/runtime/catalog-expiry-smoke.json`.

## API và DB

- Truy vấn danh sách chỉ chọn ID để lọc/sắp xếp/phân trang, rồi lấy đúng metadata của trang; không còn `SELECT n.*` hoặc đếm chương cho từng truyện trong bước sắp xếp toàn kho.
- Số chương và vị trí mới nhất được tính chính xác theo lô cho các ID thuộc trang trên chỉ mục `(novel_id,pos)`. Khám Phá, tìm kiếm thông thường, xếp hạng và chi tiết không phụ thuộc vào việc tổng hợp toàn bộ kho; không dùng bộ đếm crawler chưa hoàn tất.
- Chỉ bộ lọc/sắp xếp theo số chương dùng bản tổng hợp toàn kho, tạo khi có yêu cầu và làm mới mỗi 20 giây trong lúc tính năng còn được dùng. Dừng làm mới sau 60 giây không dùng để tránh quét ổ đĩa liên tục. Bản tổng hợp hết hạn sau 30 giây; request trùng dùng chung một lượt cập nhật. Lỗi thống kê không được thay bằng số liệu giả.
- Mỗi truy vấn tổng hợp có giới hạn thực thi 15 giây tại MariaDB, thấp hơn timeout HTTP 20 giây. Chỉ timeout ở phía HTTP không đủ: trong quá trình đo đã phát hiện truy vấn tổng hợp của tiến trình test đã thoát vẫn còn chạy trong DB. Các truy vấn tổng hợp quá hạn thuộc ứng dụng đã được hủy; không hủy truy vấn nhập dữ liệu.
- Cache công khai giới hạn 256 mục/8 MiB, tối đa 30 giây, gộp request trùng nhau, không cache lỗi. Thời hạn phản hồi không vượt thời hạn của thống kê mà nó sử dụng. Thích/đề cử/tặng quà thành công vô hiệu cache công khai.
- Thêm `view=card`: phản hồi giữ `success`, `data`, `pagination`, thêm `description_preview` tối đa 300 ký tự và `catalog_ttl_ms` còn lại. Không lặp mảng `books`; không gửi mô tả đầy đủ. Request cũ không có `view=card` giữ nguyên `data`/`books` và mô tả đầy đủ. API chi tiết vẫn đếm lượt xem và lấy trạng thái tài khoản riêng.
- JSON hỗ trợ gzip và `Vary: Accept-Encoding`; audio giữ nguyên streaming/Range. Tủ sách/lịch sử lấy thông tin truyện theo lô, không còn N+1. Chi tiết chương lấy metadata và nội dung trong một truy vấn.

Không thay đổi bảng nguồn, schema, quyền của tài khoản API hay crawler. MariaDB trên máy này ban đầu chỉ có **16 MiB** buffer pool. Đã tăng trực tiếp lên **256 MiB**, xác nhận resize hoàn tất và cập nhật `C:\xampp\mysql\bin\my.ini`; không restart DB. Bản cấu hình trước thay đổi nằm ở `server/runtime/mysql-config-before-catalog.ini`. Máy có 32 GB RAM, còn hơn 16 GB khả dụng lúc điều chỉnh.

Nếu cần hoàn nguyên bộ nhớ: đổi riêng `innodb_buffer_pool_size` về `16M` trong cấu hình và chạy `SET GLOBAL innodb_buffer_pool_size=16777216` bằng tài khoản quản trị. Việc hoàn nguyên sẽ giảm hiệu năng; không cần phục hồi dữ liệu vì thay đổi này không sửa bảng.

## App và tương thích

- Khám Phá tải độc lập 20 truyện mới, 9 banner, 6 đề cử; mỗi phần có loading/lỗi/thử lại riêng. Kết quả nhanh hiện ngay, phần lỗi không xóa dữ liệu đã tải.
- Một snapshot công khai gọn được lưu để mở lại nhanh, không chứa đánh dấu, theo dõi hay tiến độ tài khoản. Thời hạn app dùng phần TTL còn lại từ server, không cộng thêm một vòng cache 30 giây. Thao tác chọn truyện/đánh dấu không gia hạn dữ liệu.
- Danh sách, tìm kiếm và xếp hạng dùng card; chi tiết vẫn tải mô tả đầy đủ và hiển thị trước khi mục lục hoàn tất. Mô tả rút gọn không ghi đè bản đầy đủ trong bộ nhớ offline; trường thiếu không ghi đè trạng thái cá nhân, số 0 vẫn được giữ đúng.
- Giữ phân trang và đầy đủ mục lục, kể cả chương ở cuối danh sách; giữ nguyên luồng đọc/nghe và dữ liệu tài khoản.

## Kiểm tra và vận hành

17 kiểm thử server và 59 kiểm thử app đạt; TypeScript và ESLint ở các file thay đổi đạt. Bao gồm lỗi tải một khu vực, thử lại độc lập, cache hết hạn/giới hạn/gộp request/lỗi, TTL thống kê, dữ liệu công khai không chứa trạng thái riêng, mô tả đầy đủ, số chương thực tế, gzip, phân trang và riêng tư tài khoản.

Lệnh đo lại (API phải đang chạy):

```powershell
node scripts/benchmark-catalog.mjs --samples 10
node scripts/benchmark-catalog.mjs --base https://novel.nexflow.click/api --samples 5
```

API đã khởi động lại bằng script quản trị có sẵn. APK standalone chứa JS mới tại `android/app/build/outputs/apk/standalone/app-standalone.apk`. Metro và ADB giữ tắt; chưa cài lại APK hoặc kiểm tra thao tác trên máy ảo trong đợt này.

## Bổ sung cho Danh sách truyện và Xếp hạng

- Hai màn hình dùng chung bộ quản lý danh sách phân trang. Dữ liệu đã có được giữ trong lúc làm mới hoặc khi làm mới lỗi; hỗ trợ kéo xuống làm mới và thử lại trang tải thêm mà không tải lại trang đầu.
- Cache tách theo từng bộ lọc/sắp xếp và từng tab xếp hạng. Quay lại bộ lọc/tab còn hạn dùng lại đúng danh sách và trang đã tải; TTL vẫn bị giới hạn bởi trang cũ nhất.
- Khóa request tải thêm đồng bộ để nhiều sự kiện `onEndReached` liên tiếp chỉ tạo một request. Loại trùng ID ở ranh giới các trang; phản hồi cũ không được cập nhật màn hình sau khi đổi tab/bộ lọc, kể cả chuỗi A → B → A hoặc sau khi unmount.
- Chọn sắp xếp chỉ gửi một tiêu chí. Trước đó việc chọn tiêu chí mới ghép với tiêu chí cũ thành chuỗi mà API không nhận diện, dẫn đến sắp xếp rơi về mặc định.
- Thêm 7 kiểm thử cho cache cũ/lỗi, khóa phân trang, loại trùng, A → B → A, thử lại trang lỗi, TTL và thao tác thật trên hai component. Đo qua HTTPS: danh sách trang đầu 693 ms, trang 2 theo lượt đọc 180 ms, lọc hoàn thành theo đề cử 151 ms; xếp hạng lượt xem/đề cử/yêu thích lần lượt 1.377/145/150 ms. Mỗi request trả 20 truyện, HTTP 200 và phân trang tiếp hợp lệ. Kết quả chi tiết ở `server/runtime/list-ranking-smoke.json`.
