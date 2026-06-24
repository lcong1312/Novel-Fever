import type {Book, Chapter} from '../types';

export const demoBook: Book = {
  id: 'demo-ly-gia',
  title: 'Lý Gia Tu Tiên Ký',
  author: 'NovelFever sample',
  status: 'Demo offline',
  categories: ['Tu tiên', 'Gia tộc', 'Huyền huyễn'],
  chapterCount: 1,
  updatedAt: new Date().toISOString(),
  description:
    'Chương mẫu để app có thể đọc, nghe và tải offline ngay cả khi API chưa phản hồi.',
  coverUrl:
    'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=600&q=80',
};

export const demoChapter: Chapter = {
  id: '25251675',
  bookId: demoBook.id,
  title: 'Chương 1: Lý Gia',
  index: 1,
  content: `Chương 1: Lý Gia.

Tổ Đường Lý Gia.

"Lý Hạc, thổ thuộc tính 28 điểm, trung phẩm tư chất".

Một ông lão vẻ ngoài hiền lành, mặc một bộ áo vải màu xám tro, quan sát tinh cầu trên bàn có 28 chấm nhỏ, đang phát ra màu vàng nhạt, cao giọng nói.

Thiếu niên 12 tuổi được gọi là Lý Hạc, nhìn tinh cầu phát sáng, lại nghe được ông lão lời nói, trên nét mặt đã lộ ra nụ cười vui mừng.

Ông lão lúc này cũng lộ ra nụ cười nói với thiếu niên.

"Không tệ, trung phẩm tư chất, trước 50 tuổi tu đến Khai Linh Cảnh hậu kỳ cũng là có thể, ngươi về phía sau ta đứng đi".

"Gia Lão quá khen".

Lý Hạc lúc này chắp tay nói, vui vẻ bước về phía sau ông lão.

Thấy vậy, ông lão cũng thu lại nụ cười, chú ý đến phía dưới bốn người khác, tiếp tục nói.

"Người tiếp theo".`,
};
