# Rà soát web Đọc Truyện ngày 27/12/2026

## Phạm vi và trạng thái

Đã kiểm tra mã trình duyệt, API Express, các truy vấn MySQL phục vụ trang đọc, xác thực và quyền nghe. Web hiện dùng [server/reader/web](../server/reader/web) và [danh sách tài nguyên được phép](../server/src/readerAssets.js). Các tệp bản 10 ở thư mục cha được giữ nguyên để đối chiếu. Dịch vụ chỉ phục vụ các tệp giao diện trong danh sách của bản mới.

**Bản 11 đã hoạt động trên [doctruyen.nexflow.click](https://doctruyen.nexflow.click/).** Lúc 16 giờ 58 ngày 27/12/2026, cổng 8787 và HTTPS công khai đều trả đúng phiên khách, chính sách bảo mật và đủ 5 tệp giao diện khớp từng byte với mã đã kiểm thử. Không cần sửa bảng dữ liệu hoặc cài lại ứng dụng Android.

## Phát hiện và biện pháp đã thực hiện

| Mức ưu tiên | Phát hiện | Thay đổi |
| --- | --- | --- |
| Cao | Web lưu mã phiên dùng chung API trong `sessionStorage`. Phiên này tồn tại trên máy chủ 30 ngày. | Trình duyệt dùng phiên riêng tối đa 24 giờ, tách khỏi mã Bearer của ứng dụng. API đăng nhập web chỉ trả trạng thái kích hoạt. Máy chủ chỉ chấp nhận cookie này cho trạng thái phiên, đăng xuất và nghe. |
| Cao | Khi dùng cookie, trình duyệt có thể đính kèm thông tin đăng nhập tự động. | Yêu cầu đúng tên miền, `X-Reader`, kiểm tra nguồn và `Sec-Fetch-Site`. Khi ghi, yêu cầu JSON và đúng `Origin`. Trên HTTPS công khai dùng cookie `__Host-reader` với `HttpOnly`, `Secure`, `SameSite=Strict`, đường dẫn `/` và không đặt `Domain`. Trên loopback HTTP dùng tên riêng để chạy thử. |
| Cao | Dữ liệu cũ trong tủ sách và tham số địa chỉ có thể sai định dạng. | Kiểm tra mã truyện và vị trí chương trước khi dùng trong liên kết, truy vấn hoặc lưu lại. Nội dung chương dùng `textContent`. CSP chỉ cho tải ảnh và mã từ cùng nguồn, chặn đóng khung và gửi biểu mẫu trực tiếp. |
| Trung bình | Mở một chương phải tải toàn bộ thông tin truyện, 100 mục trong mục lục rồi mới lấy nội dung. | `GET /api/reader/books/:book/chapters/:offset` trả thông tin cần thiết cùng một chương. Vị trí bắt đầu từ 0 theo thứ tự mục lục. Tiêu đề dùng số chương gốc, kể cả khi khuyết chương. Vẫn ghi nhận một lượt đọc khi mở thành công. |
| Trung bình | Lọc số chương cũng phải tính vị trí cuối của mọi truyện. Một lượt đã vượt giới hạn 15 giây. | Tách truy vấn đếm theo chỉ mục `idx_novel`. Chỉ tính cả `MAX(pos)` khi sắp xếp theo vị trí cuối. Giữ giới hạn thời gian. Lượt kiểm thử kế tiếp đạt trong 432 ms, thời gian còn phụ thuộc bộ đệm MySQL và tiến trình nhập truyện. |
| Trung bình | Chờ mục nổi bật mới tải các mục còn lại. Lỗi lưu trữ trình duyệt có thể làm gián đoạn đọc. | Tải song song ba khu vực, mỗi khu vực có thể thử lại riêng. Dùng gzip và bộ nhớ đệm cho tệp tĩnh có phiên bản. Đọc và ghi tủ sách có xử lý lỗi, chỉ lưu trường cần hiển thị và vị trí đọc. |

Quy tắc cookie dựa trên [MDN về Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie). Kiểm tra nguồn yêu cầu và tiêu đề riêng theo [hướng dẫn phòng chống CSRF của OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). Quy tắc gửi biểu mẫu tham khảo [MDN về form-action](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/form-action).

Người đọc cần đăng nhập lại một lần để nghe sau khi đổi phiên bản web. Mã cũ được gỡ khỏi bộ nhớ của tab khi tải mã mới. Các phiên cũ trong MySQL vẫn theo thời hạn ban đầu và có thể thu hồi từ mục **Phiên đăng nhập** trong app. Không đăng xuất đồng loạt tài khoản của người dùng. Tủ sách web và lịch sử vẫn lưu theo trình duyệt, vì vậy người dùng chung hồ sơ trình duyệt có thể thấy lịch sử của nhau.

## Kết quả đo

Edge 159 chạy trên máy chủ thử, khung 393 × 851 px, độ trễ giả lập 80 ms, tải xuống 1.000.000 byte/giây. Cơ sở dữ liệu tạm gồm 27 truyện, mỗi truyện 120 chương. Đo tám lần đổi chương sau khi mở trang, bỏ lần đổi đầu và lấy trung vị bảy lần còn lại. Thời gian tính đến lúc trình duyệt thấy nội dung chương mới. Mẫu văn bản lặp nên tỷ lệ nén thực tế sẽ khác.

| Chỉ số | Bản 10 | Bản 11 |
| --- | ---: | ---: |
| Yêu cầu API mỗi lần chuyển chương | 3 | 1 |
| Thời gian chuyển chương | 201 ms | 110 ms |
| Nội dung phản hồi sau nén | 1.826 byte | 427 byte |
| JavaScript và CSS tải ban đầu | 37.840 byte | 16.660 byte |
| Số ký tự lưu trong tủ với một truyện | 1.684 | 211 |

Đã kiểm tra thêm trên cổng nội bộ với kho thật, gồm trang chủ, tìm kiếm, chi tiết **Đạo Giới Thiên Hạ**, mở mục lục 9.463 chương, chuyển chương, mở hộp đăng nhập khi nhấn Nghe và Tủ sách. Không phát sinh lỗi JavaScript, CSP hoặc HTTP trong lượt cuối.

## Xác minh trên tên miền công khai

Lúc 17 giờ, Edge mở trang chủ trên HTTPS, tìm truyện, tải ảnh bìa và mục lục, mở chương 1, chuyển sang chương 2, đổi cỡ chữ và chế độ tối, mở hộp đăng nhập khi nhấn **Nghe truyện**, kiểm tra vị trí đang đọc trong Tủ sách và mở Xếp hạng. Trình duyệt chỉ gọi một lần cho mỗi chương, lần lượt ở vị trí 0 và 1. Không có lỗi thực thi JavaScript hay yêu cầu tài nguyên của trang bị lỗi. Không dùng tài khoản thật hoặc tạo âm thanh trên dịch vụ công khai.

Edge ghi nhận một sự kiện CSP. Trình duyệt đã chặn mã thống kê từ `static.cloudflareinsights.com` được thêm ở lớp Cloudflare. Mã này không nhận dữ liệu trong lượt thử. Giữ quy tắc `script-src 'self'` để chỉ chạy mã từ trang đọc. Thống kê phụ thuộc vào mã này có thể thiếu lượt truy cập.

## Kiểm thử và đưa vào sử dụng

Từ thư mục `server` chạy `npm test`, `npm run test:epub`, `npm run test:reader` và `npm run test:reader-browser`. Ba nhóm đầu đạt tổng cộng 43 bài. Hai nhóm riêng cho web dùng cơ sở dữ liệu tạm, cần quyền MySQL tương tự kiểm thử EPUB. Bài kiểm tra giả lập tiêu đề HTTP do đường hầm chuyển tiếp đã xác nhận Express đặt đúng thuộc tính cookie công khai và phiên hết hạn sau 24 giờ trong MySQL. Bài này chạy hoàn toàn trên máy thử.

Bài trình duyệt cần Python có Playwright và Microsoft Edge. Bài này kiểm tra đăng nhập thật bằng tài khoản mẫu, quyền nghe, đăng xuất liên tab, thao tác phát và tạm dừng với âm thanh im lặng, lưu tủ, cỡ chữ, chế độ tối, lỗi lưu trữ, bìa mặc định và độ rộng 320–1.280 px. `npm audit --omit=dev` tại `server` báo 0 cảnh báo ở lần chạy này.

Khi có lần cập nhật tiếp theo cho mã máy chủ, khởi động lại riêng `NovelFeverAPI` trong PowerShell quản trị. Bản 11 đã được nạp và kiểm tra.

```powershell
Restart-Service -Name NovelFeverAPI
```

Sau khi dịch vụ lên, kiểm tra bằng Node từ thư mục dự án. Lệnh kiểm tra phiên khách, chính sách nội dung, đường dẫn có phiên bản trong HTML và đối chiếu nội dung 5 tệp tĩnh với bản trong dự án. Cả hai địa chỉ cần trả về `5 assets OK`.

```powershell
node server/scripts/check-reader.mjs
```

Nếu trang còn ở bản cũ, so sánh kết quả cổng 8787 với tên miền trước khi xử lý bộ đệm của đường hầm. Chưa đo tải đồng thời từ Internet, chưa đánh giá hạ tầng Cloudflare, cấu hình nội bộ Windows hay chất lượng giọng thật trong lần này. Dịch vụ đang chạy dưới LocalSystem. Nên chuyển sang tài khoản riêng sau khi kiểm tra quyền tệp, tunnel và GPU trong môi trường thử.
