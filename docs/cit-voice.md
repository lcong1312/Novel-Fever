# Giọng đọc CIT Voice Studio

Ứng dụng Android dùng CIT Voice Studio tại `D:\cde\cit-voice-studio`, qua API truyện `https://novel.nexflow.click/api`. Đã bỏ bộ tạo giọng Google, bộ TTS của Android và lựa chọn nguồn giọng offline. Tính năng tải văn bản để đọc offline vẫn hoạt động; tạo giọng cần kết nối API.

Trong màn hình nghe, mở Cài đặt để chọn giọng có sẵn trong CIT. Danh sách giọng được lấy từ mô hình đang chạy; không công khai các giọng nhân bản riêng của máy chủ. Tạm dừng/nghe tiếp giữ vị trí trong file âm thanh; tốc độ và cao độ được áp dụng khi phát. Nội dung được chia thành đoạn tối đa 300 ký tự. App tạo tuần tự đến hết chương hiện tại và chương kế tiếp, không chờ phát xong từng đoạn. Khi nghe đến khoảng 65% chương đã chuẩn bị kế tiếp, hàng đợi tiếp tục mở rộng sang chương sau nữa. Hai đoạn đầu được tạo trước khi bắt đầu nghe. Yêu cầu tạo giọng cách nhau ít nhất 1,1 giây để không vượt giới hạn API khi dùng lại file đã có.

Android giữ hàng đợi file đã tạo, chuẩn bị sẵn MediaPlayer kế tiếp và nối bằng setNextMediaPlayer. Chuyển đoạn/chương do native thực hiện; JS chỉ cập nhật nội dung, tiến độ và tiêu đề, không dừng rồi mở lại âm thanh. Dừng, tua hoặc đổi giọng/chương thủ công hủy hàng đợi cũ. Nếu tạo giọng hoặc mạng chậm hơn tốc độ phát và bộ đệm cạn, vẫn phải đợi âm thanh mới; lỗi tạo giọng được báo trên màn hình.

Khi gặp lỗi mạng, timeout, HTTP 408/425/429 hoặc 5xx, app tự thử lại tối đa 5 lần sau lần gọi đầu tiên, cách nhau 1, 2, 4, 8 và 10 giây. Cơ chế này áp dụng cho tạo voice, kiểm tra công việc tạo voice, lấy chương tiếp và tải file âm thanh Android. Lỗi kiểm tra công việc tiếp tục dùng mã công việc cũ. Lỗi file kế tiếp không dừng đoạn đang phát; lỗi file đang phát giữ hàng đợi và mở lại gần vị trí vừa dừng. Dừng/tua/đổi giọng hủy các lần thử cũ. App hiển thị số lần đang thử và chỉ báo cần thao tác lại khi hết lượt; lỗi dữ liệu hoặc quyền truy cập không được thử lại tự động.

API bổ sung:

- `GET /tts/voices`: giọng có sẵn.
- `POST /tts/jobs`: `{chapter_id, text, voice_id?}`; chỉ nhận đoạn văn thực sự thuộc chương, tối đa 900 ký tự. Trả công việc ngay để app hiển thị đang tạo giọng.
- `GET /tts/jobs/:id`: trạng thái queued/generating/ready/failed.
- `GET /tts/audio/:id`: WAV hoàn chỉnh, hỗ trợ Range và header `X-AI-Generated: true`.

Máy chủ xử lý tuần tự, giới hạn hàng đợi và lưu WAV trong `server/runtime/voice-cache` với hạn mức 1 GiB. File CIT được giữ nguyên, bao gồm thông tin âm thanh do AI tạo. Những đoạn trùng chương/giọng/nội dung/mô hình dùng lại file đã tạo. Bộ nhớ đệm không phải chế độ giọng offline trên điện thoại.

Tác vụ Windows `NovelFever-API` đã có trigger khi khởi động máy. Supervisor dùng lại CIT đang chạy ở cổng 8001; nếu chưa chạy, nó mở `.venv\Scripts\python.exe -m uvicorn apps.web_stream:app --host 127.0.0.1 --port 8001 --ws none` trong nền, với thư mục làm việc là CIT. Không cần mở cửa sổ CIT trước khi nghe truyện. API không chuyển tiếp trang quản lý, đổi mô hình hoặc nhân bản giọng qua Cloudflare.

Nhật ký: `server/runtime/voice.out.log`, `voice.err.log` khi supervisor tự mở CIT. Nếu dùng CIT desktop đã chạy sẵn, nhật ký thuộc tiến trình desktop. Có thể kiểm tra trực tiếp `http://127.0.0.1:8001/health` trên PC. Khi CIT đang nạp mô hình hoặc lỗi, app hiển thị lỗi để thử lại, không đổi sang Google.

Kiểm tra: `npm test` trong `server`, `yarn test --runInBand` ở thư mục ứng dụng, `yarn tsc --noEmit`, và `scripts/build-android.ps1 -Install` để build/cài trên MuMu.
