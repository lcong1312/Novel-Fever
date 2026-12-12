# Cải thiện phản hồi và danh sách dài

## Những thay đổi

- Dùng bộ icon SVG thống nhất cho thanh điều hướng, nút đọc/nghe, chương trước/sau, tìm kiếm, bộ lọc và các công cụ. Icon có kích thước và màu rõ ràng, không phụ thuộc ký tự của font Android.
- Mở màn hình với loading giữa vùng nội dung trước khi dựng các thành phần lớn. Danh sách chương khi nghe là native modal có tiêu đề, nút đóng và xử lý Back Android; âm thanh tiếp tục khi mở danh sách.
- Mục lục, danh sách chương ở trang chi tiết, truyện, tủ sách, tìm kiếm và xếp hạng dùng FlatList. Danh sách chương có chiều cao dòng cố định và có thể nhảy thẳng tới chương hiện tại.
- Đọc/ghi metadata chương theo lô 200 bản ghi, thay cho từng lượt đọc riêng lẻ. Danh sách offline có chỉ mục theo truyện và cache trong bộ nhớ. Các lượt ghi được tuần tự hóa, giữ nguyên nội dung và trạng thái đã tải.
- Việc mở chương không phải chờ ghi xong toàn bộ mục lục xuống bộ nhớ. Những phần lưu offline tiếp tục chạy sau khi nội dung đã xuất hiện.
- Những màn hình cùng tải mục lục chia sẻ một yêu cầu đang chạy. Cache mục lục có hạn sử dụng và giới hạn số truyện; cache màn hình cũng có giới hạn để không tăng bộ nhớ mãi.
- Tìm kiếm bỏ qua phản hồi của truy vấn cũ. Phân trang bỏ qua kết quả thuộc bộ lọc/tab đã chuyển đi. Các lỗi tải danh sách có thông báo và nút thử lại; request JSON có timeout 20 giây.
- Sửa bộ hẹn lưu tiến độ nghe bị đặt lại liên tục trước khi kịp chạy. Tiến độ nghe được lưu/đồng bộ định kỳ và khi tạm dừng, đổi màn hình; tủ sách được làm mới sau thay đổi tiến độ.
- Thao tác gửi biểu mẫu và bắt đầu phát có trạng thái đang xử lý. Bỏ các số đánh giá/bình luận mẫu ở các vị trí đã rà soát; không tạo điểm 4.9 hoặc 33 đánh giá khi chưa có dữ liệu.

## Kiểm tra

- TypeScript không có lỗi; ESLint không có lỗi. Bật thêm quy tắc không cho text nằm trực tiếp trong View để tránh lỗi Android ở các header mới.
- Kiểm thử danh sách 10.000 chương: số dòng được dựng ban đầu nhỏ hơn 100; chọn chương và vị trí chương 8.501 đúng.
- Kiểm thử modal hiển thị loading trước khi dựng danh sách; lưu 1.000 metadata theo lô vẫn giữ nội dung đã tải; tìm kiếm cũ không ghi đè kết quả mới; hai màn hình chỉ tạo một request mục lục chung.
- Kiểm tra trên MuMu: trang chủ, tủ sách, trang chi tiết và mục lục 4.475 chương, đọc chương, nghe và mở/đóng mục lục trong lúc phát, danh sách truyện và xếp hạng.

Build và cài lại:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -Install
```

APK độc lập: `android/app/build/outputs/apk/standalone/app-standalone.apk`.
Các kiểm tra thực tế được thực hiện trên MuMu; chưa đo trên điện thoại thật hoặc build iOS.
