# Giọng đọc CIT Voice Studio

Ứng dụng Android dùng CIT Voice Studio tại `D:\cde\cit-voice-studio`, qua API truyện `https://novel.nexflow.click/api`. Đã bỏ bộ tạo giọng Google, bộ TTS của Android và lựa chọn nguồn giọng offline. Tính năng tải văn bản để đọc offline vẫn hoạt động; tạo giọng cần kết nối API.

Trong màn hình nghe, mở Cài đặt để chọn giọng có sẵn trong CIT. Danh sách giọng được lấy từ mô hình đang chạy; không công khai các giọng nhân bản riêng của máy chủ. Tạm dừng/nghe tiếp giữ vị trí trong file âm thanh; tốc độ và cao độ được áp dụng khi phát. Nội dung được chia thành đoạn tối đa 300 ký tự. App Android gửi tối đa hai lô đang xử lý, mỗi lô bốn đoạn cùng chương và cùng giọng. CIT Voice Studio nhận các đoạn qua `/api/tts/narration-batch` trên loopback. Với VieNeu v3 Turbo CUDA, `infer_batch` tổng hợp nhiều đoạn trong cùng lượt chạy mô hình. Đường dẫn này nằm trong `apps/web_stream.py` của CIT và cần được triển khai cùng bản API truyện.

API lưu từng đoạn riêng và có thể mã hóa AAC trong khi GPU xử lý lô tiếp theo. Android tải tối đa ba tệp đồng thời, có thể tải tiếp phần còn thiếu qua HTTP Range. App bắt đầu phát khi tệp đầu tiên đã tải trọn vẹn. Hàng đợi luôn theo thứ tự văn bản dù các tệp hoàn tất khác thứ tự.

Android chuẩn bị chương hiện tại và chương kế tiếp. Khi phát đến khoảng 65% chương kế tiếp, app chuẩn bị thêm chương sau nữa. MediaPlayer phát tệp cục bộ và nối đoạn bằng `setNextMediaPlayer`. Tệp đã phát được xóa. Khi mất mạng, phần đã tải vẫn phát được. Các yêu cầu mạng tạm lỗi tự thử lại và giữ nguyên vị trí. Nếu nghe hết toàn bộ phần dự trữ trước khi có mạng trở lại, app phải chờ tải thêm. Dừng, tua hoặc đổi giọng hủy công việc đang chờ phía app và dọn các tệp của phiên cũ.

## Quyền nghe truyện

Người đọc vẫn có thể đọc văn bản mà không cần tài khoản. Khi bấm **Nghe** hoặc **Nghe tiếp**, người chưa đăng nhập được đưa thẳng tới màn hình đăng nhập. Sau khi đăng nhập, tài khoản đã kích hoạt mở đúng chương và vị trí đã chọn. Chỉ tài khoản đã đăng nhập nhưng chưa kích hoạt mới nhận thông báo “Hãy liên hệ Zalo 8434333196 để kích hoạt tài khoản.”

Trong phpMyAdmin, mở **macthu → nf_users**, sửa đúng tài khoản và đặt `isactive` bằng `1` để cho phép nghe hoặc `0` để thu hồi. Giá trị mặc định khi thêm cột cho tài khoản cũ và khi đăng ký mới là `0`. Người dùng có thể bấm Nghe lại sau khi được kích hoạt. API đăng ký và cập nhật hồ sơ không cho người dùng tự cấp quyền này.

Mọi yêu cầu tới `/api/tts/*` đều cần `Authorization: Bearer <token>`, kể cả tải một phần tệp đã lưu. API đọc lại trạng thái tài khoản từ MySQL mỗi lần. Thiếu phiên hoặc phiên hết hạn trả HTTP 401. Tài khoản chưa kích hoạt trả HTTP 403. Các APK cũ không gửi token sẽ bị từ chối khi tạo hoặc tải thêm âm thanh. Máy chủ không thể thu hồi dữ liệu đã tải về thiết bị hay thay đổi cách các APK cũ hiển thị lỗi.

## API giọng đọc

- `GET /tts/access` kiểm tra quyền nghe mà không gọi CIT. Ứng dụng Android kiểm tra khi mở màn hình nghe, khi trở lại ứng dụng và định kỳ trong phiên.
- `GET /tts/voices` trả danh sách giọng có sẵn.
- `POST /tts/jobs/batch` nhận `{chapter_id, texts, voice_id?, audio_format: "aac"}` và trả danh sách công việc theo đúng thứ tự gửi. Mỗi lô có từ một đến bốn đoạn thuộc chương, tối đa 900 ký tự mỗi đoạn.
- `POST /tts/jobs` tiếp tục nhận yêu cầu cho một đoạn.
- `GET /tts/jobs/:id` trả trạng thái công việc.
- `GET /tts/audio/:id` trả tệp WAV hoặc M4A/AAC hoàn chỉnh, hỗ trợ Range và header `X-AI-Generated: true`.

Bộ nhớ đệm máy chủ ở `server/runtime/voice-cache` có hạn mức 1 GiB. Các yêu cầu trùng chương, giọng, nội dung, mô hình và định dạng dùng chung tệp.

## Chuẩn bị giọng đọc khi khởi động

Dịch vụ Windows `CITVoiceStudio` tự nạp mô hình khi khởi động máy. Dịch vụ `NovelFeverAPI` quản lý API và Cloudflare Tunnel, kiểm tra CUDA và yêu cầu nạp mô hình GPU nếu cần. Trên Windows, tiến trình Python phục vụ CIT được nâng từ `Normal` lên `AboveNormal` để được ưu tiên khi nhiều ứng dụng cùng cần CPU. Windows vẫn có thể dùng các lõi CPU cho việc khác khi CIT rảnh.

Khi CIT báo đã sẵn sàng trên PyTorch/CUDA và chưa có CUDA graph, API đọc thử bằng giọng có sẵn. API bắt đầu với một câu ngắn, sau đó đọc tối đa hai lô bốn đoạn tùy giới hạn VRAM và số graph CIT cho phép. Lô cuối dùng đoạn dài gần 300 ký tự như ứng dụng. CIT giữ mô hình và các CUDA graph trong bộ nhớ để tái sử dụng. API bỏ âm thanh thử ngay sau khi kiểm tra, ưu tiên yêu cầu thật giữa các lượt và không tạo tệp trong bộ nhớ đệm truyện.

API kiểm tra lại sau mỗi 30 giây khi rảnh để phát hiện CIT khởi động lại. Khi đã có graph, API bỏ qua bước đọc thử. Nếu CIT chưa sẵn sàng, các chức năng đọc truyện bằng văn bản vẫn hoạt động. Có thể tắt bước đọc thử bằng `CIT_VOICE_WARMUP=0` trong `server/.env` rồi khởi động lại `NovelFeverAPI`.

Kiểm tra `device` là `cuda` tại `http://127.0.0.1:8001/health`. Tại `http://127.0.0.1:8001/api/gpu/memory`, `graphs` là số CUDA graph đã lưu và `used_gb` là dung lượng PyTorch đang giữ tính theo GiB. Dung lượng thay đổi theo văn bản và giới hạn bộ nhớ của CIT. Cơ chế này không bảo đảm độc quyền CPU hoặc VRAM khi máy quá tải.

Xem kết quả đọc thử trong `server/runtime/api.out.log` và lỗi trong `server/runtime/api.err.log`. Nhật ký CIT nằm trong `D:\cde\cit-voice-studio\work\windows-service\logs`.

Kiểm tra: `npm test` trong `server`, `yarn test --runInBand` ở thư mục ứng dụng, `yarn tsc --noEmit`, và `scripts/build-android.ps1 -Install` để build/cài trên MuMu.
