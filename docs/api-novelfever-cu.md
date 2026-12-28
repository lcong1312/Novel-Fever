# API NovelFever cũ và cách ứng dụng đọc chương

Ứng dụng Android từng dùng địa chỉ gốc `https://android.lonoapp.net/api`. Tài liệu này mô tả các yêu cầu mà ứng dụng gửi tại commit `c6cf866`

## Từ danh sách truyện đến nội dung chương

| Bước | Yêu cầu tại `c6cf866` | Dữ liệu cần giữ |
| --- | --- | --- |
| 1. Liệt kê hoặc tìm truyện | `GET /books` | Đọc mảng `books`, hoặc `data` nếu không có mảng `books`. Giữ `id` và `slug` của truyện. |
| 2. Xem chi tiết truyện | `GET /books/{bookId}` | Hàm `getBook` chuẩn hóa đối tượng `data` thành tên truyện, tác giả, ảnh bìa, giới thiệu và các trường thống kê. |
| 3. Lấy mục lục | `GET /chapters?book_id={bookId}&filter[book_id]={bookId}&filter[type]=published&limit=1000` | Đọc mảng `chapters` hoặc `data`. Giữ ID của chương muốn đọc. Bản này chỉ gửi một yêu cầu với giới hạn 1.000 mục. |
| 4. Đọc một chương | `GET /chapters/{chapterId}` | Đọc đối tượng `data`. Nếu `data.content` có nội dung mã hóa, ứng dụng giải mã rồi gán văn bản vào `chapter.content`. |

`normalizeChapter` lấy ID từ `id` hoặc `chapter_id`, tên từ `name` hoặc `title`. Trường `index` dùng để hiển thị thứ tự. Ví dụ, để đọc chương thứ 3, lấy ID của mục tương ứng trong mục lục rồi truyền ID đó cho `getChapter`. Giá trị `3` chỉ dùng được làm ID nếu máy chủ thực sự trả về ID đó.

### Tham số của danh sách truyện

| Tham số của `GET /books` | Giá trị ứng dụng gửi |
| --- | --- |
| `page`, `limit` | Mặc định là trang `1`, mỗi trang `20` truyện. |
| `filter[state]` | Mặc định là `published`. |
| `sort` | Mặc định là `-new_chap_at`, sắp theo thời điểm có chương mới, mới nhất trước. |
| `include` | `author,creator,genres,tags`. |
| `filter[keyword]` | Từ khóa tìm kiếm đã bỏ khoảng trắng hai đầu. Từ khóa rỗng khiến `searchBooks` gọi lại danh sách mặc định. |

Ví dụ minh họa yêu cầu tìm “tiên hiệp” ở trang 2, viết trước bước mã hóa URL để dễ đọc.

```http
GET /api/books?page=2&limit=20&filter[state]=published&filter[keyword]=tiên hiệp&include=author,creator,genres,tags&sort=-new_chap_at
```

`buildApiUrl` mã hóa từng tên và giá trị tham số bằng `encodeURIComponent`, bỏ giá trị rỗng hoặc `undefined`. `findBooks` trả về `{books, pagination}`. Khi có `pagination.next`, dùng số trang đó để lấy tiếp. Hai hàm tiện ích `listBooks` và `searchBooks` trả mảng rỗng cả khi yêu cầu lỗi, nên muốn phân biệt lỗi mạng với tìm kiếm không có kết quả thì dùng `findBooks`.

### Hai phiên bản của API chi tiết chương

| Phiên bản | Cách gọi của `getChapter` |
| --- | --- |
| `6178c12` | `GET /chapter_detail?book_slug={bookId}&chapter_id={chapterId}`. Tên tham số trên URL là `book_slug`, nhưng mã cũ truyền nguyên đối số `bookId`. |
| Từ `a8188ec`, gồm cả `c6cf866` | `GET /chapters/{chapterId}`. Hàm mã hóa ID trong đường dẫn và gửi Bearer token nếu được truyền vào. `bookId` được dùng khi chuẩn hóa kết quả. |

Trong cả hai bản, `getChapter` trả thẳng chương mẫu nếu nhận ID truyện hoặc chương demo. Để đối chiếu luồng mạng trong mã nguồn, cần theo nhánh xử lý ID lấy từ mục lục.

### Giải mã trường `data.content`

Phần này diễn ra trên thiết bị sau khi ứng dụng nhận được dữ liệu chương. Hàm `unlockChapter` là một thao tác riêng với máy chủ (`POST /unlocks`, body gồm `chapter_id`). Điểm vào của bộ giải mã là `decryptNovelFeverContent(content)`. [Mã nguồn bộ giải mã](../src/services/decrypt.ts)

1. `extractNovelFeverContentKey` gọi `trim()` rồi kiểm tra chuỗi dài ít nhất 33 ký tự. Hàm lấy 16 ký tự bằng `slice(17, 33)` làm khóa, với chỉ số bắt đầu từ 0. Ghép `slice(0, 17)` với `slice(33)` để khôi phục phần Base64.
2. `parseNovelFeverEncryptedContent` giải Base64 thành chuỗi UTF-8 rồi phân tích JSON. Đối tượng phải có `iv` và `value`. Kiểu dữ liệu còn khai báo `mac` tùy chọn, nhưng hàm giải mã cũ không kiểm tra trường này.
3. `decryptNovelFeverContent` chuyển khóa thành byte UTF-8, giải Base64 của `iv`, rồi truyền `value` vào `CryptoJS.AES.decrypt` với `CBC` và `NoPadding`.
4. Hàm chuyển kết quả sang UTF-8, bỏ các ký tự NUL liên tiếp ở cuối bằng `/\0+$/g`, rồi gọi `trim()`. Đây là chuỗi mà `getChapter` gán vào `chapter.content`.

Ví dụ dùng lại hàm có sẵn với một phản hồi chương đã nhận, từ một mô-đun nằm cùng thư mục với `decrypt.ts`.

```ts
import {decryptNovelFeverContent} from './decrypt';

function readChapterText(payload: {data: {content?: string}}) {
  const content = payload.data.content;
  return content ? decryptNovelFeverContent(content) : undefined;
}
```

Nếu chuỗi quá ngắn, hàm báo `NovelFever encrypted content is too short.`. Nếu JSON thiếu `iv` hoặc `value`, hàm báo `NovelFever encrypted content must contain iv and value.`. Lỗi phân tích JSON hoặc UTF-8 có thể phát sinh sớm hơn. Khi đọc qua `getChapter`, ứng dụng đã thực hiện bước giải mã, nên màn hình đọc dùng trực tiếp `chapter.content`. Để xem cách phiên bản hiện tại nhận biết nội dung đã ở dạng văn bản, tra `normalizeChapter` trong [mã xử lý API hiện tại](../src/services/api.ts).

## Quy ước yêu cầu và phản hồi

Ứng dụng ghép đường dẫn với địa chỉ gốc, trừ URL tuyệt đối của dịch vụ chat. Các header cấu hình cũ gồm `Accept: application/json`, `X-App: app.android`, `X-App-Id: app.android` và `X-Api-Key` lấy từ cấu hình phiên bản đó. Khi hàm nhận token, nó thêm `Authorization: Bearer <token>`. Với body JSON, nó thêm `Content-Type: application/json`. Riêng tải tệp dùng `FormData` và để thư viện mạng tự đặt kiểu nội dung multipart.

`requestJson` coi HTTP ngoài nhóm 2xx hoặc `success: false` là lỗi, ưu tiên thông báo từ `message`. Phản hồi rỗng hoặc không phân tích được thành JSON cũng gây lỗi. Với hàm dùng `payloadList`, ứng dụng ưu tiên mảng mang tên tài nguyên, sau đó mới đọc mảng `data`.

## Các API còn lại ở bản cũ

Trong các bảng dưới đây, trường của GET nằm trong query. Trường của POST, PATCH và DELETE nằm trong body JSON, trừ chỗ ghi rõ khác.

### Khám phá truyện

| Yêu cầu | Công dụng và tham số |
| --- | --- |
| `GET /genres`, `GET /tags`, `GET /books/options` | Danh mục thể loại, thẻ và các tùy chọn của truyện. |
| `GET /topboxes` | Truyện nổi bật. Gửi `filter[topboxable.kind]=1`, `limit=10` theo mặc định, đọc mảng `data`. |
| `GET /books/ranking` | Bảng xếp hạng. Gửi `gender=1`, `kind=1`, `type=view`, năm và tháng hiện tại (`year`, `month`), `limit=10`, `page=1` theo mặc định. Ứng dụng đổi `views` thành `view`, `votes` thành `vote`, `like` hoặc `likes` thành `gift`. |
| `GET /books/suggests` | Truyện gợi ý theo `book_id`, mặc định `limit=10`. |
| `GET /books/ranks`, `GET /books/fans` | Hạng và danh sách người hâm mộ của một truyện. Cả hai gửi `filter[book_id]`. |

### Tủ truyện, tiến độ và tương tác

| Yêu cầu | Công dụng và tham số |
| --- | --- |
| `GET /bookmarks`, `GET /readings` | Tủ truyện đã lưu và lịch sử đọc. Hàm tổng hợp lấy từng trang 30 mục, theo `pagination.next` hoặc `last`, bỏ trùng theo ID truyện và giới hạn số trang yêu cầu ở 100. |
| `POST /bookmarks`, `DELETE /bookmarks` | Thêm hoặc bỏ đánh dấu, đều gửi `book_id` trong body. |
| `POST /readings` | Lưu `book_id`, `chapter_id`, `scroll_percent`. Hàm nhận `scrollOffset` nhưng bản cũ chỉ gửi tỷ lệ cuộn. |
| `POST /subscriptions`, `DELETE /subscriptions` | Theo dõi hoặc bỏ theo dõi. POST gửi `book_id` trong body, DELETE gửi trong query. |
| `GET /comments` | Lấy bình luận, mặc định `limit=20`. Gửi `book_id` hoặc `chapter_id` cùng `filter[object_id]` và `filter[object_type]` tương ứng (`Book` hoặc `Chapter`). |
| `POST /comments` | Gửi `book_id`, `content`, `object_id`, `object_type` và `chapter_id` nếu bình luận chương. |
| `GET /reviews`, `POST /reviews` | GET gửi `book_id`, `limit` (mặc định 20). POST gửi `book_id`, `content`, `score_overall`, `score_character`, `score_world`, `score_story`. Điểm thành phần mặc định bằng điểm tổng. |
| `POST /votes`, `POST /likes` | Bỏ phiếu gửi `book_id`, `ballots_count` (mặc định 1). Thích chương gửi `chapter_id`. Thích truyện, bình luận hoặc bài đánh giá gửi `likeable_id`, `likeable_type`. |
| `POST /translate_rate`, `POST /reports` | Chấm bản dịch gửi `book_id`, `rate` và `chapter_id` nếu có. Báo cáo gửi `reason` cùng ID truyện hoặc chương liên quan. |
| `GET /gifts`, `POST /books/gifts/donate` | Xem danh sách quà hoặc tặng quà cho truyện với `book_id`, `gift_type`, `amount` (mặc định 1). |

### Tài khoản và các dịch vụ khác

| Yêu cầu | Công dụng và tham số |
| --- | --- |
| `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Đăng nhập gửi `email`, `password`, `device_name="Android Device"`. Ứng dụng đọc `data.token` hoặc `data.access_token`. Làm mới phiên gửi `refresh_token`. Đăng xuất gửi token trong header. |
| `POST /auth/callback/{provider}` | Đăng nhập qua `google`, `facebook` hoặc `apple`. Client gửi cùng giá trị ở hai trường `access_token` và `token`. |
| `POST /auth/register`, `POST /auth/forgot-password`, `POST /auth/resend-verification` | Đăng ký gửi `email`, `password`, `name` nếu có. Hai yêu cầu sau gửi `email`. |
| `GET /account`, `PATCH /account/setting`, `POST /account/security` | Đọc hồ sơ cá nhân, gửi đối tượng tùy chỉnh hoặc gửi `email` để đổi địa chỉ email. |
| `POST /auth/change-password`, `POST /auth/destroy` | Đổi mật khẩu với `old_password` nếu có và `new_password`. Hàm xóa tài khoản gửi yêu cầu không có body. |
| `GET /account/devices`, `DELETE /account/devices` | Xem phiên đăng nhập hoặc yêu cầu xóa một phiên bằng `device_id`. |
| `GET /users/{userId}`, `POST /users/impersonate` | Xem hồ sơ theo ID. Mã cũ cũng khai báo thao tác đổi danh tính với `user_id`. Quyền thực thi do máy chủ quyết định. |
| `GET /auth/balance`, `GET /auth/ballot`, `GET /account/transactions` | Xem số dư, số phiếu và lịch sử giao dịch. |
| `POST /account/exchange-balance`, `POST /auth/upgrade`, `POST /auth/redeem` | Lần lượt gửi `amount` để đổi số dư, `plan` để nâng cấp và `code` để đổi thưởng. |
| `GET /tasks`, `POST /my-tasks`, `GET /notifications` | Xem nhiệm vụ, nhận thưởng với `task_id`, xem thông báo. |
| `GET /tickets`, `POST /tickets`, `POST /attachments` | Xem phiếu hỗ trợ, tạo phiếu bằng `subject` và `content`, tải tệp bằng `FormData`. |
| `GET /init`, `GET /faqs` | Lấy cấu hình khởi tạo và danh sách câu hỏi thường gặp. |
| `GET https://chat.truyen.onl/v1/rooms` | Danh sách phòng chat trên máy chủ riêng. Ứng dụng đọc mảng `data`. |

Các đường dẫn `/notification`, `/tracking` và `/users/profile` cũng xuất hiện trong bảng hằng số. Riêng việc khai báo tên đường dẫn chưa cho biết phương thức, tham số hay phản hồi của máy chủ.

## Tra lại mã nguồn đúng phiên bản

Chạy từ thư mục gốc của repo. Lệnh đầu mở cấu hình kết nối cũ. Hai lệnh tiếp theo cho phép so sánh `getChapter` giữa hai phiên bản. Lệnh cuối mở đúng bộ giải mã đi cùng client cũ.

```powershell
git show c6cf866:src/config.ts
git show 6178c12:src/services/api.ts
git show c6cf866:src/services/api.ts
git show c6cf866:src/services/decrypt.ts
```
