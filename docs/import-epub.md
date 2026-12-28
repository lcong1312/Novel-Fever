# Nhập truyện từ EPUB

## Trên điện thoại

1. Đăng nhập, mở **Tài khoản → Import EPUB** và chọn một tệp `.epub` tối đa 50 MiB.
2. Đối chiếu tên truyện, tác giả, số chương trong kho và số chương của EPUB. Bấm **Hủy** để bỏ tệp nếu thông tin không đúng.
3. Xác nhận phương án nhập. Nếu ứng dụng báo **Thay toàn bộ chương**, việc thay đổi có hiệu lực với mọi độc giả của truyện đó.
4. Nhấn **Mở Tủ Truyện** để xem truyện trong **Đánh dấu**. Tài khoản khác vẫn có thể tìm thấy truyện trong kho chung.

Từ bản 0.0.11, nếu truyện thiếu bìa hoặc ảnh không tải được, ứng dụng hiển thị [bìa mặc định Mặc Thư Các](../src/assets/default-book-cover.png) vừa khung. Các truyện đã nhập trước đó cũng tự dùng bìa này. Ảnh gốc trong kho truyện vẫn được giữ nguyên.

### Khi Android vẫn hiện tệp đã xóa

Mục **Gần đây** trên Android có thể giữ tên tệp cũ. Nếu tệp đã di chuyển, nhấn **Chọn lại tệp** rồi mở đúng thư mục hiện tại. Nếu tệp đã bị xóa, hãy tải lại vào thư mục **Tải xuống** trên thiết bị hoặc máy ảo MuMu.

Từ bản Android 0.0.10, ứng dụng kiểm tra quyền đọc và sao chép tệp vào bộ nhớ đệm riêng trước khi gửi. Ứng dụng xóa bản tạm sau khi tải lên hoặc khi gửi thất bại. Tệp gốc vẫn nằm trong thư mục bạn đã chọn.

## Quy tắc so sánh

Máy chủ tìm truyện theo tên và tác giả, chuẩn hóa Unicode, chữ hoa thường và khoảng trắng. Hai tác giả khác tên được tách thành hai truyện. Nếu một bên thiếu tác giả, có thể đối chiếu theo tên duy nhất. Máy chủ dừng khi còn nhiều kết quả phù hợp.

| Dữ liệu trong kho | Sau khi xác nhận |
| --- | --- |
| Chưa có truyện | Tạo truyện và các chương. Tài khoản tạo truyện trở thành chủ sở hữu. |
| Số chương EPUB bằng hoặc ít hơn | Giữ nguyên chương và nguồn cũ, thêm bản đang có vào Đánh dấu của người nhập. |
| EPUB dài hơn và khớp đoạn cuối | Giữ nguyên mã các chương cũ, chỉ thêm phần tiếp theo. Nếu kho chưa có chương nào, nhập từ chương đầu. |
| EPUB dài hơn và không khớp đoạn cuối | Chỉ quản trị viên hoặc chủ sở hữu truyện được xác nhận thay toàn bộ chương. Mọi thay đổi nằm trong cùng giao dịch với thao tác thêm vào tủ. Nếu ghi lỗi, giao dịch được hoàn tác. |

Máy chủ so sánh tối đa 3 chương cuối của bản trong kho với **chính các vị trí đó** trong EPUB. Ví dụ, nếu kho có 100 chương và EPUB có 120 chương, máy chủ đối chiếu chương 98–100 của hai bản. So sánh cả tiêu đề và nội dung, bỏ qua tiền tố số chương trong tiêu đề và khác biệt khoảng trắng. Nếu số thứ tự cũ bị khuyết, không tự nối.

Nguồn của truyện được tạo mới, nối thêm hoặc thay chương là `Import Epub`. Nối chương không chuyển quyền sở hữu truyện. Truyện có sẵn từ nguồn khác và truyện có chủ tài khoản đã bị xóa là truyện chung. Khi thay toàn bộ chương, các chương có mã mới. Máy chủ chuyển dấu đọc của từng người về đầu chương có số thứ tự tương ứng. Nội dung đã tải ngoại tuyến trên thiết bị khác có thể vẫn là bản cũ cho tới khi đồng bộ.

## Mô tả và ảnh bìa

Máy chủ ưu tiên mô tả trong tệp OPF của EPUB. Nếu thiếu, máy chủ đọc phần **Giới thiệu truyện** trên trang thông tin đầu sách, giữ các đoạn văn và bỏ thẻ HTML. Trang thông tin riêng như `info.xhtml` của AudioTruyenFull không tính vào số chương. Máy chủ cũng lấy thể loại và trạng thái khi sách ghi rõ các thông tin này.

Ảnh bìa có thể được khai báo bằng `cover-image` của EPUB 3, thẻ `meta` của EPUB 2 hoặc đường dẫn trong trang bìa. Máy chủ chỉ đọc ảnh JPEG, PNG, WebP hoặc GIF bên trong tệp, tối đa 8 MiB và 24 triệu điểm ảnh. Khi xác nhận, máy chủ lưu bìa JPEG vừa khung 1.200 × 1.800 dưới thư mục `epub` của `COVER_ROOT` và trả đường dẫn `/api/covers/:id` cho ứng dụng. Ảnh thiếu hoặc lỗi không làm gián đoạn nhập văn bản. Máy chủ không tải ảnh từ liên kết bên ngoài.

Với truyện tạo từ EPUB, chủ sở hữu hoặc quản trị viên có thể nhập lại để bổ sung những trường còn trống, kể cả khi số chương không tăng. Các trường đã có dữ liệu được giữ nguyên. Máy chủ xóa bản EPUB tải lên sau khi phân tích nên cần chọn lại tệp để bổ sung bìa còn thiếu.

Một số bản cũ lưu trang thông tin có dòng “Epub tạo bởi” và “Giới thiệu truyện” ở vị trí đầu tiên. Máy chủ giữ trang này và thứ tự cũ. Khi đối chiếu để nối chương, số chương trong bản xem trước không tính trang thông tin nên có thể ít hơn một so với danh sách đang đọc.

## Phân quyền trong phpMyAdmin

Tại bảng `macthu.nf_users`, đặt `role` bằng `1` để cấp quyền quản trị hoặc `0` để thu hồi. Giá trị mặc định là `0`. Tên hiển thị, email và trường `role` do app gửi lên không cấp quyền. Máy chủ đọc lại quyền trong MySQL khi xác nhận thay chương. `isactive` vẫn chỉ điều khiển quyền nghe.

Bảng `nf_epub_books` lưu chủ sở hữu theo mã truyện và mã tài khoản. Việc thêm một truyện có sẵn vào Đánh dấu không tạo quyền sở hữu. Mọi tài khoản đăng nhập có thể tạo truyện mới, thêm truyện vào tủ và nối phần tiếp theo khi các chương cuối khớp.

## Danh sách EPUB

Từ phiên bản 0.0.12, **Tài khoản → Danh sách EPUB** chỉ hiện khi máy chủ xác nhận `role = 1`. Quản trị viên có thể tìm theo tên truyện hoặc tác giả, chạm vào truyện để xem chi tiết và kéo xuống để làm mới.

- Truyện tạo mới từ EPUB có nút thùng rác. Bấm **Hủy** để giữ nguyên hoặc **Xóa truyện** để xóa vĩnh viễn truyện, các chương và thảo luận liên quan. Truyện cũng được gỡ khỏi tủ và lịch sử đọc trên máy chủ của mọi tài khoản. Tệp EPUB gốc và các bản tải ngoại tuyến trên thiết bị khác vẫn còn.
- Truyện có sẵn được nối hoặc thay chương bằng EPUB có nhãn **Được bảo vệ**. Cả quản trị viên lẫn người nhập đều không thể xóa truyện này bằng chức năng trên.
- Nếu truyện vừa được nhập thêm hoặc thay chương, máy chủ từ chối xác nhận cũ. Hãy kiểm tra lại thông tin mới trước khi quyết định.

## Máy chủ

Trên bản cài mới dùng `scripts/provision-local.mjs`. Khi nâng cấp bản đã có `nf_users.isactive`, chạy từ thư mục `server` với Node từ 20.19 và tài khoản triển khai MySQL cục bộ. Nếu MySQL root có mật khẩu, cung cấp qua biến môi trường `MYSQL_ADMIN_PASSWORD` cho lệnh nâng cấp. Dịch vụ API vẫn chạy bằng tài khoản MySQL `novelfever`.

```powershell
npm ci
node scripts/enable-epub.mjs
Restart-Service NovelFeverAPI
```

Lệnh cuối cần PowerShell quản trị Windows. Khi nâng cấp tính năng bìa, chạy lại các lệnh trên để cài `sharp` và cấp quyền cập nhật các cột `description`, `genres`, `status` và `cover_path` trong bảng `novels`. Tài khoản chạy dịch vụ cần quyền ghi vào thư mục `epub` dưới `COVER_ROOT` (mặc định là `D:/macthu-assets/covers`). Cấu hình này không tự chọn quản trị viên. Khi kiểm tra sau khởi động, gửi `POST /api/imports/epub` không kèm phiên sẽ nhận HTTP 401. HTTP 404 cho biết cần kiểm tra lại bản dịch vụ đang chạy.

### Giao thức nhập

- `POST /api/imports/epub` nhận `multipart/form-data` với một trường `file` và mã phiên Bearer. Phản hồi chứa mã tạm `key`, tên và tác giả, số chương `count`, số chương cũ `existing` và phương án `action` thuộc nhóm `create`, `keep`, `append` hoặc `replace`.
- `POST /api/imports/epub/:key/confirm` nhận JSON có `action` giống bản xem trước. Yêu cầu phải dùng cùng phiên, trong vòng 10 phút. Máy chủ kiểm tra lại số chương, quyền và phương án trước khi ghi. Tệp tạm bị xóa sau khi kết thúc.
- `DELETE /api/imports/epub/:key` hủy bản xem trước của phiên này. Một phiên chỉ giữ một bản xem trước gần nhất.

Máy chủ đọc thứ tự tài liệu trong EPUB, hỗ trợ mục lục NCX và trình đơn điều hướng EPUB 3. Ngoài bìa, máy chủ chỉ nhập văn bản. Tệp được mã hóa và truyện chỉ có hình ảnh không được hỗ trợ. Giới hạn 20.000 chương, 256 MiB sau giải nén và 192 MiB văn bản trung gian. Mỗi dòng dữ liệu chương phải dưới 768 KiB để vừa giới hạn gói MySQL trên máy hiện tại.

### API quản trị

Sau khi nâng cấp, `GET /api/admin/epubs` không kèm phiên trả HTTP 401. Nếu nhận HTTP 404, kiểm tra dịch vụ đã nạp bản mới chưa. Cả hai API đều yêu cầu phiên Bearer của tài khoản có `role = 1`.

- `GET /api/admin/epubs?page=1&limit=20&q=...` liệt kê truyện có nguồn `Import Epub` theo lần đồng bộ gần nhất. Chỉ truyện có bản ghi tạo mới trong `nf_epub_books` được trả về với `can_delete` bằng `true` và mã `revision`.
- `DELETE /api/admin/epubs/:bookId` nhận JSON có `revision` từ danh sách. Máy chủ kiểm tra lại tài khoản, phiên, nguồn truyện, bản ghi tạo mới và phiên bản trong giao dịch. Truyện được bảo vệ trả HTTP 403, phiên bản cũ trả HTTP 409. MySQL chỉ cấp quyền xóa truyện qua view `nf_deletable_epubs`. Khi nâng cấp từ 0.0.9–0.0.11 cần chạy lại `node scripts/enable-epub.mjs` để tạo view và cấp quyền này.

### Kiểm thử

Từ thư mục `server`, dùng `npm test` cho các bài kiểm tra hiện có và `npm run test:epub` cho quy trình nhập. Bài kiểm tra EPUB cần quyền tạo và gỡ cơ sở dữ liệu cùng tài khoản MySQL tạm. Chỉ sao chép cấu trúc bảng, tạo dữ liệu mẫu trong cơ sở riêng và dọn sau khi chạy. Không dùng truyện đang phục vụ để thử thay chương.
