export type Book = {
  id: string;
  slug?: string;
  title: string;
  author?: string;
  source?: string;
  authorId?: string;
  translator?: string;
  coverUrl?: string;
  bannerUrl?: string;
  description?: string;
  descriptionPreview?: string;
  status?: string;
  kind?: string;
  sex?: string;
  categories?: string[];
  chapterCount?: number;
  updatedAt?: string;
  isFavorite?: boolean;
  viewCount?: number;
  voteCount?: number;
  likeCount?: number;
  commentCount?: number;
  reviewCount?: number;
  wordCount?: number;
  reviewScore?: string;
  ratingCount?: number;
  following?: boolean;
  currentChapterId?: string;
  currentChapterIndex?: number;
  latestChapterIndex?: number;
};

export type Chapter = {
  id: string;
  bookId: string;
  title: string;
  index: number;
  createdAt?: string;
  price?: number;
  status?: string;
  encryptedContent?: string;
  content?: string;
  downloadedAt?: string;
  readProgress?: number;
};

export type User = {
  id: string;
  name: string;
  isactive?: boolean;
  role?: 0 | 1;
  email?: string;
  phone?: string;
  avatar?: string;
  level?: number;
  exp?: number;
  score?: number;
  tokens?: number;
  ballot?: number;
  rank?: number;
  sex?: string;
  birthday?: string;
  bank?: string;
  group?: string;
};

export type Comment = {
  id: string;
  body: string;
  userName?: string;
  createdAt?: string;
};

export type Review = {
  id: string;
  body: string;
  score?: number;
  characterScore?: number;
  worldScore?: number;
  storyScore?: number;
  userName?: string;
};

export type Mission = {
  id: string;
  title: string;
  description?: string;
  reward?: number;
  completed?: boolean;
};

export type NotificationItem = {
  id: string;
  title: string;
  body?: string;
  createdAt?: string;
  read?: boolean;
};

export type Transaction = {
  id: string;
  title: string;
  amount?: number;
  createdAt?: string;
};

export type ChatRoom = {
  id: string;
  title: string;
  lastMessage?: string;
  updatedAt?: string;
};

export type Ticket = {
  id: string;
  title: string;
  body?: string;
  status?: string;
  createdAt?: string;
};

export type FaqItem = {
  id: string;
  question: string;
  answer?: string;
};

export type LoginSession = {
  id: string;
  title: string;
  ip?: string;
  updatedAt?: string;
  current?: boolean;
};

export type ReadingProgress = {
  bookId: string;
  chapterId: string;
  chapterIndex?: number;
  chapterTitle?: string;
  scrollOffset: number;
  scrollPercent?: number;
  updatedAt: string;
};

export type TtsProgress = {
  bookId: string;
  chapterId: string;
  textOffset: number;
  elapsed: number;
  updatedAt: string;
};

export type ReaderSettings = {
  fontSize: number;
  fontFamily:
    | 'Nunito Sans'
    | 'AvenirNext'
    | 'Merriweather'
    | 'Rubik'
    | 'Karla'
    | 'Verdana'
    | 'Arial'
    | 'Century'
    | 'Bookerly'
    | 'Noto Sans'
    | 'Helvetica Neue'
    | 'Palatino';
  lineHeight: number;
  theme: 'light' | 'cream' | 'green' | 'brown' | 'dark';
  readingMode: 'scrolling' | 'paging';
  ttsRate: number;
  ttsPitch: number;
};

export type Screen =
  | {name: 'explore'}
  | {name: 'search'}
  | {name: 'bookList'; sort?: string; title?: string}
  | {
      name: 'detail';
      bookId: string;
      backScreen?: Screen;
      initialChapterId?: string;
    }
  | {
      name: 'reader';
      bookId: string;
      chapterId: string;
      backScreen?: Screen;
      startScrollPercent?: number;
    }
  | {name: 'comments'; bookId: string; chapterId?: string}
  | {name: 'addReview'; bookId: string}
  | {name: 'gifts'; bookId: string}
  | {name: 'rating'; bookId: string; chapterId?: string}
  | {name: 'report'; bookId?: string; chapterId?: string}
  | {name: 'library'}
  | {name: 'ranking'}
  | {name: 'profile'}
  | {name: 'login'}
  | {name: 'register'}
  | {name: 'forgot'}
  | {name: 'resendVerify'}
  | {name: 'passwordSettings'}
  | {name: 'emailSettings'}
  | {name: 'settings'}
  | {name: 'config'}
  | {name: 'userSettings'}
  | {name: 'themeConfig'}
  | {name: 'notificationConfig'}
  | {name: 'libSettings'}
  | {name: 'vipSettings'}
  | {name: 'profileSettings'}
  | {name: 'setup'}
  | {name: 'missions'}
  | {name: 'balance'}
  | {name: 'ballot'}
  | {name: 'notifications'}
  | {name: 'messages'}
  | {name: 'chat'; roomId?: string}
  | {name: 'tickets'}
  | {name: 'ticket'; ticketId?: string}
  | {name: 'transactions'}
  | {name: 'loginSessions'}
  | {name: 'epubList'}
  | {name: 'publicProfile'; userId: string}
  | {name: 'fans'; bookId?: string}
  | {name: 'redeem'}
  | {name: 'exploreLib'}
  | {name: 'exploreLibV3'}
  | {name: 'faqs'}
  | {name: 'suggest'; bookId?: string}
  | {name: 'contents'; bookId: string; backScreen?: Screen}
  | {
      name: 'tts';
      bookId: string;
      chapterId: string;
      backScreen?: Screen;
      startPlaying?: boolean;
      startTextOffset?: number;
    }
  | {
      name: 'ttsBg';
      bookId: string;
      chapterId: string;
      backScreen?: Screen;
      startPlaying?: boolean;
      startTextOffset?: number;
    };
