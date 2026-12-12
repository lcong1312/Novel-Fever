# Điều hướng đọc và nghe truyện

App dùng chung một lịch sử điều hướng cho nút Back trên giao diện và Back Android. `backScreen` chỉ là đích dự phòng khi màn hình được mở mà không có lịch sử; bấm Back không tạo thêm một trang mới.

| Thao tác | Kết quả |
| --- | --- |
| Trang chi tiết → đọc → danh sách chương → chọn chương khác → Back | Trở lại danh sách chương, giữ thứ tự và vị trí cuộn |
| Đóng danh sách chương đã mở từ màn đọc | Về màn đọc đã mở danh sách |
| Chương trước, chương sau hoặc tự chuyển chương | Thay chương trong màn đọc hiện tại, không chồng lịch sử các chương |
| Back khi bảng công cụ/cài đặt/tải truyện đang mở | Đóng bảng trước, vẫn ở màn đọc |
| Nghe → chọn chương trong drawer → Back | Đọc đúng chương đang nghe, ở vị trí nghe hiện tại |
| Chọn lại chính chương đang nghe trong drawer | Đóng drawer, không dừng hoặc phát lại chương |
| Đọc → bình luận → đóng bình luận | Về đúng màn đọc, không nhảy sang tài khoản |
| Đọc → thông tin truyện → Back | Về màn đọc đã mở thông tin |
| Tìm kiếm → bộ lọc/danh sách truyện → Back | Về màn tìm kiếm |
| Tài khoản → cài đặt → Back | Về tài khoản |

Các bảng nổi dùng native Modal để Back Android được xử lý tại bảng trước khi tới lịch sử của app. Chuyển từ nghe về đọc cập nhật chương/vị trí trên màn đọc tương ứng, không quay về chương cũ hoặc tạo vòng lặp đọc/nghe.

Vị trí được truyền lúc chuyển chế độ chỉ áp dụng một lần. Khi quay về màn đọc sau đó, app phục hồi tiến độ đã lưu mới nhất thay vì áp lại vị trí cũ.

Mã chính: `src/services/navigation.ts`, `src/services/NavigationContext.tsx`, `App.tsx`.

Kiểm tra: TypeScript, ESLint, 38 kiểm thử tự động và 10 kiểm tra luồng thực tế trên MuMu. Kết quả tại máy triển khai nằm trong `server/runtime/android-setup/navigation-tests.log` và `navigation-device-results.json`.
