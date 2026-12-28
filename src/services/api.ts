import {API_CONFIG} from '../config';
import {demoBook, demoChapter} from '../data/demo';
import type {
  Book,
  Chapter,
  ChatRoom,
  Comment,
  FaqItem,
  LoginSession,
  Mission,
  NotificationItem,
  ReadingProgress,
  Review,
  Ticket,
  Transaction,
  User,
} from '../types';
import {decryptNovelFeverContent} from './decrypt';
import {setCatalogFreshness} from './catalogFreshness';

type ApiPayload<T> = {
  data?: T;
  books?: T;
  chapters?: T;
  bookmarks?: T;
  readings?: T;
  comments?: T;
  reviews?: T;
  tasks?: T;
  tickets?: T;
  transactions?: T;
  devices?: T;
  pagination?: {
    current?: number;
    next?: number | null;
    prev?: number | null;
    last?: number;
    limit?: number;
    total?: number;
  };
  success?: boolean;
  message?: string;
  catalog_ttl_ms?: number;
};
type RawRecord = Record<string, unknown>;
type BookFilters = Record<string, string | number | undefined>;
type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown>;
  token?: string;
};

const BOOK_INCLUDE = 'author,creator,genres,tags';
export const API_ENDPOINTS = {
  login: '/auth/login',
  logout: '/auth/logout',
  register: '/auth/register',
  refresh: '/auth/refresh',
  forgot: '/auth/forgot-password',
  resendVerify: '/auth/resend-verification',
  changePassword: '/auth/change-password',
  destroyAccount: '/auth/destroy',
  googleLogin: '/auth/callback/google',
  facebookLogin: '/auth/callback/facebook',
  appleLogin: '/auth/callback/apple',
  account: '/account',
  accountSetting: '/account/setting',
  accountSecurity: '/account/security',
  accountDevices: '/account/devices',
  adminEpubs: '/admin/epubs',
  books: '/books',
  chapters: '/chapters',
  chapterDetail: '/chapter_detail',
  bookmarks: '/bookmarks',
  readings: '/readings',
  unlocks: '/unlocks',
  translateRate: '/translate_rate',
  likes: '/likes',
  comments: '/comments',
  reviews: '/reviews',
  options: '/books/options',
  genres: '/genres',
  tags: '/tags',
  donate: '/books/gifts/donate',
  gifts: '/gifts',
  ranks: '/books/ranks',
  fans: '/books/fans',
  subscriptions: '/subscriptions',
  votes: '/votes',
  topboxes: '/topboxes',
  suggests: '/books/suggests',
  ranking: '/books/ranking',
  faqs: '/faqs',
  init: '/init',
  chatRooms: '/chat/rooms',
  attachments: '/attachments',
  profile: '/account',
  userSettings: '/account/setting',
  missions: '/tasks',
  claimTask: '/my-tasks',
  balance: '/auth/balance',
  exchangeBalance: '/account/exchange-balance',
  upgrade: '/auth/upgrade',
  ballot: '/auth/ballot',
  notifications: '/notifications',
  notification: '/notification',
  tracking: '/tracking',
  transactions: '/account/transactions',
  loginSessions: '/account/devices',
  tickets: '/tickets',
  redeem: '/auth/redeem',
  reports: '/reports',
  ratings: '/translate_rate',
  users: '/users',
  userProfile: '/users/profile',
  impersonate: '/users/impersonate',
};

function text(value: unknown) {
  return value == null ? undefined : String(value);
}

function buildApiUrl(
  path: string,
  query: Record<string, string | number | undefined>,
) {
  const base = path.startsWith('http')
    ? path
    : `${API_CONFIG.baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    );

  return params.length ? `${base}?${params.join('&')}` : base;
}

function imageFrom(raw: RawRecord) {
  const cover =
    raw.cover || raw.poster || raw.thumbnail || raw.image || raw.avatar;
  if (Array.isArray(cover)) {
    return text(cover[0]);
  }
  if (cover && typeof cover === 'object') {
    const record = cover as RawRecord;
    return (
      text(record['300']) ||
      text(record['600']) ||
      text(record.default) ||
      text(Object.values(record)[0])
    );
  }
  return text(cover);
}

function payloadList<T>(payload: ApiPayload<T[]>, key?: keyof ApiPayload<T[]>) {
  if (key && Array.isArray(payload[key])) {
    return payload[key] as T[];
  }
  if (Array.isArray(payload.data)) {
    return payload.data;
  }
  return [];
}

export function normalizeBook(raw: RawRecord): Book {
  const source = (
    raw.book && typeof raw.book === 'object' ? raw.book : raw
  ) as RawRecord;
  const genres = Array.isArray(source.genres)
    ? source.genres
    : Array.isArray(source.categories)
    ? source.categories
    : [];
  const tags = Array.isArray(source.tags) ? source.tags : [];
  const categories = [...genres, ...tags]
    .map(item => text((item as RawRecord).name) || text(item))
    .filter(Boolean) as string[];

  const currentChapterId =
    text(raw.chapter_id) ||
    text(raw.current_chapter_id) ||
    text(raw.currentChapterId) ||
    text(raw.bookmarked_chapter_id) ||
    text(raw.bookmarkedChapterId) ||
    text(source.chapter_id) ||
    text(source.current_chapter_id) ||
    text(source.currentChapterId) ||
    text(source.bookmarked_chapter_id) ||
    text(source.bookmarkedChapterId);
  const currentChapterIndex =
    Number(
      raw.chapter_index ||
        raw.current_chapter_index ||
        raw.currentChapterIndex ||
        raw.bookmarked_chapter_index ||
        raw.bookmarkedChapterIndex ||
        source.chapter_index ||
        source.current_chapter_index ||
        source.currentChapterIndex ||
        source.bookmarked_chapter_index ||
        source.bookmarkedChapterIndex,
    ) || undefined;
  const latestChapterIndex =
    Number(
      source.latest_index ||
        source.latestChapter ||
        source.latest_chapter ||
        source.chapter_count ||
        source.chapters_count ||
        raw.latest_index ||
        raw.latestChapter ||
        raw.latest_chapter,
    ) || undefined;

  return {
    id:
      (raw.book && typeof raw.book === 'object'
        ? text((raw.book as RawRecord).id)
        : undefined) ||
      text(raw.topboxable_id) ||
      text(raw.book_id) ||
      text(source.id) ||
      `${Date.now()}`,
    slug: text(source.slug),
    title:
      text(source.name) || text(source.title) || text(raw.name) || 'Không tên',
    source: text(source.source),
    author:
      text((source.author as RawRecord | undefined)?.name) ||
      text((source.creator as RawRecord | undefined)?.name) ||
      text(source.author_name) ||
      text(raw.owner_name),
    authorId:
      text((source.author as RawRecord | undefined)?.id) ||
      text(source.author_id),
    translator:
      text((source.translator as RawRecord | undefined)?.name) ||
      text(source.translator_name),
    coverUrl:
      imageFrom(source) || text(raw.banner_mobile) || text(raw.banner_desktop),
    bannerUrl:
      text(raw.banner_mobile) ||
      text(raw.banner_desktop) ||
      text(raw.bg_desktop),
    description:
      text(source.synopsis) ||
      text(source.description) ||
      text(source.intro) ||
      text(source.short_description),
    descriptionPreview: text(source.description_preview),
    status:
      text(source.status_name) || text(source.status) || text(source.state),
    kind: text(source.kind_name) || text(source.kind),
    sex: text(source.sex_name) || text(source.sex),
    categories,
    chapterCount:
      source.chapter_count != null
        ? Number(source.chapter_count)
        : Number(
            source.chapter_count ||
              source.chapters_count ||
              source.latest_index ||
              source.chapters,
          ) || undefined,
    updatedAt: text(source.new_chap_at) || text(source.updated_at),
    viewCount:
      source.view_count == null ? undefined : Number(source.view_count),
    voteCount:
      source.vote_count == null ? undefined : Number(source.vote_count),
    likeCount:
      source.like_count == null ? undefined : Number(source.like_count),
    commentCount:
      Number(source.comment_count || source.comments_count) || undefined,
    reviewCount:
      Number(source.review_count || source.reviews_count) || undefined,
    wordCount: Number(source.word_count || source.words_count) || undefined,
    reviewScore: text(source.review_score),
    ratingCount:
      Number(source.rating_count || source.reviews_count) || undefined,
    following:
      source.following == null && source.subscription_status == null
        ? undefined
        : Boolean(source.following || source.subscription_status),
    currentChapterId,
    currentChapterIndex,
    latestChapterIndex,
  };
}

export function normalizeChapter(
  raw: RawRecord,
  bookId: string,
  index = 0,
): Chapter {
  return {
    id: text(raw.id) || text(raw.chapter_id) || `${bookId}-${index + 1}`,
    bookId,
    title: text(raw.name) || text(raw.title) || `Chương ${index + 1}`,
    index:
      Number(raw.index || raw.latest_index || raw.order || raw.number) ||
      index + 1,
    createdAt: text(raw.created_at) || text(raw.published_at),
    price: Number(raw.price) || undefined,
    status: text(raw.status),
    content: raw.content_format === 'plain' ? text(raw.content) : undefined,
    encryptedContent:
      raw.content_format === 'plain' ? undefined : text(raw.content),
  };
}

function normalizeUser(raw: RawRecord): User {
  return {
    id: text(raw.id) || '',
    isactive: raw.isactive === true || raw.isactive === 1,
    role: raw.role === 1 ? 1 : 0,
    name: text(raw.name) || text(raw.username) || 'Reader',
    email: text(raw.email),
    phone: text(raw.phone),
    avatar: imageFrom(raw),
    level: Number(raw.level) || undefined,
    exp: Number(raw.exp) || undefined,
    score: Number(raw.score) || undefined,
    tokens: Number(raw.tokens) || undefined,
    ballot: Number(raw.ballot) || undefined,
    rank: Number(raw.rank) || undefined,
    sex: text(raw.sex),
    birthday: text(raw.birthday),
  };
}

function normalizeComment(raw: RawRecord): Comment {
  const user =
    raw.user && typeof raw.user === 'object' ? (raw.user as RawRecord) : {};
  return {
    id: text(raw.id) || `${Date.now()}`,
    body: text(raw.body) || text(raw.content) || text(raw.comment) || '',
    userName: text(user.name) || text(raw.user_name),
    createdAt: text(raw.created_at),
  };
}

function normalizeReview(raw: RawRecord): Review {
  const user =
    raw.user && typeof raw.user === 'object' ? (raw.user as RawRecord) : {};
  return {
    id: text(raw.id) || `${Date.now()}`,
    body: text(raw.body) || text(raw.content) || text(raw.review) || '',
    score: Number(raw.score || raw.overall) || undefined,
    characterScore: Number(raw.character_score || raw.character) || undefined,
    worldScore: Number(raw.world_score || raw.world) || undefined,
    storyScore: Number(raw.story_score || raw.story) || undefined,
    userName: text(user.name) || text(raw.user_name),
  };
}

function normalizeMission(raw: RawRecord): Mission {
  return {
    id: text(raw.id) || `${Date.now()}`,
    title: text(raw.title) || text(raw.name) || 'Nhiệm vụ',
    description: text(raw.description) || text(raw.body),
    reward: Number(raw.reward || raw.tokens || raw.score) || undefined,
    completed: Boolean(raw.completed || raw.done),
  };
}

function normalizeNotification(raw: RawRecord): NotificationItem {
  return {
    id: text(raw.id) || `${Date.now()}`,
    title: text(raw.title) || text(raw.name) || 'Thông báo',
    body: text(raw.body) || text(raw.content),
    createdAt: text(raw.created_at),
    read: Boolean(raw.read || raw.seen),
  };
}

function normalizeTransaction(raw: RawRecord): Transaction {
  return {
    id: text(raw.id) || `${Date.now()}`,
    title: text(raw.title) || text(raw.type) || 'Giao dịch',
    amount: Number(raw.amount || raw.tokens || raw.score) || undefined,
    createdAt: text(raw.created_at),
  };
}

function normalizeChatRoom(raw: RawRecord): ChatRoom {
  return {
    id: text(raw.id) || text(raw.room_id) || `${Date.now()}`,
    title: text(raw.title) || text(raw.name) || 'Phòng chat',
    lastMessage: text(raw.last_message) || text(raw.message),
    updatedAt: text(raw.updated_at),
  };
}

function normalizeTicket(raw: RawRecord): Ticket {
  return {
    id: text(raw.id) || `${Date.now()}`,
    title: text(raw.title) || text(raw.subject) || 'Ticket',
    body: text(raw.body) || text(raw.content),
    status: text(raw.status),
    createdAt: text(raw.created_at),
  };
}

function normalizeFaq(raw: RawRecord): FaqItem {
  return {
    id: text(raw.id) || `${Date.now()}`,
    question: text(raw.question) || text(raw.title) || 'FAQ',
    answer: text(raw.answer) || text(raw.body) || text(raw.content),
  };
}

function normalizeLoginSession(raw: RawRecord): LoginSession {
  return {
    id: text(raw.id) || text(raw.session_id) || `${Date.now()}`,
    title:
      text(raw.device) ||
      text(raw.user_agent) ||
      text(raw.platform) ||
      'Thiết bị đăng nhập',
    ip: text(raw.ip) || text(raw.ip_address),
    updatedAt: text(raw.updated_at) || text(raw.last_active_at),
    current: Boolean(raw.current || raw.is_current),
  };
}

async function requestJson<T>(
  path: string,
  query: Record<string, string | number | undefined> = {},
  options: RequestOptions = {},
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(buildApiUrl(path, query), {
      method: options.method || 'GET',
      signal: controller.signal,
      headers: {
        ...API_CONFIG.headers,
        ...(options.body ? {'Content-Type': 'application/json'} : {}),
        ...(options.token ? {Authorization: `Bearer ${options.token}`} : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const payload = (await response
      .json()
      .catch(() => null)) as ApiPayload<T> | null;
    if (!response.ok || payload?.success === false) {
      const errorMsg =
        payload?.message || `NovelFever API error ${response.status}`;
      throw Object.assign(new Error(errorMsg), {status: response.status});
    }
    if (!payload) {
      throw new Error('NovelFever API returned an empty response.');
    }
    return payload;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('Kết nối quá lâu. Hãy kiểm tra mạng rồi thử lại.');
    }
    throw e;
  } finally {
    clearTimeout(timeout);
  }
}

export type AdminEpubBook = Book & {
  ownerName?: string;
  canDelete: boolean;
  revision?: string;
};

export async function getEpubBooks(token: string, page = 1, q = '') {
  const result = await requestJson<RawRecord[]>(
    API_ENDPOINTS.adminEpubs,
    {page, limit: 20, q: q.trim()},
    {token},
  );
  const books = payloadList(result).map((item): AdminEpubBook => {
    const revision = item.can_delete === true && typeof item.revision === 'string'
      ? item.revision : undefined;
    // The importing account is never a fallback for the book's author.
    return {
      ...normalizeBook(item),
      author: text(item.author_name),
      ownerName: text(item.owner_name),
      canDelete: Boolean(revision),
      revision,
    };
  });
  return {
    books,
    total: result.pagination?.total ?? books.length,
    next: result.pagination?.next ?? null,
  };
}

export async function deleteEpubBook(token: string, book: AdminEpubBook) {
  if (!book.canDelete || !book.revision) {
    throw new Error('Truyện được bảo vệ và không thể xóa.');
  }
  const result = await requestJson<RawRecord>(
    API_ENDPOINTS.adminEpubs + '/' + encodeURIComponent(book.id),
    {},
    {method: 'DELETE', token, body: {revision: book.revision}},
  );
  if (result.data?.book_id !== book.id) {
    throw new Error('Chưa xác nhận được kết quả. Hãy tải lại danh sách.');
  }
}

async function postFile<T>(path: string, formData: FormData, token?: string) {
  const response = await fetch(buildApiUrl(path, {}), {
    method: 'POST',
    headers: {
      ...API_CONFIG.headers,
      ...(token ? {Authorization: `Bearer ${token}`} : {}),
    },
    body: formData,
  });
  const payload = (await response
    .json()
    .catch(() => null)) as ApiPayload<T> | null;
  if (!response.ok || payload?.success === false) {
    throw new Error(
      payload?.message || `NovelFever upload error ${response.status}`,
    );
  }
  if (!payload) {
    throw new Error('NovelFever API returned an empty upload response.');
  }
  return payload;
}

export async function findBooks({
  page = 1,
  limit = 20,
  sort = '-new_chap_at',
  filters = {},
}: {
  page?: number;
  limit?: number;
  sort?: string;
  filters?: BookFilters;
} = {}) {
  const query: Record<string, string | number | undefined> = {
    limit,
    page,
    'filter[state]': 'published',
    include: BOOK_INCLUDE,
    sort,
    view: 'card',
  };

  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      query[`filter[${key}]`] = value;
    }
  });

  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.books, query);
  return {
    books: setCatalogFreshness(
      payloadList(payload, 'books').map(normalizeBook),
      payload.catalog_ttl_ms,
    ),
    pagination: payload.pagination,
  };
}

export async function listBooks() {
  try {
    const {books} = await findBooks();
    return books;
  } catch {
    return [];
  }
}

export async function searchBooks(keyword: string) {
  const trimmed = keyword.trim();
  if (!trimmed) {
    return listBooks();
  }
  const {books} = await findBooks({filters: {keyword: trimmed}});
  return books;
}

export async function getTopBoxes({kind = 1, limit = 10} = {}) {
  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.topboxes, {
    view: 'card',
    'filter[topboxable.kind]': kind,
    limit,
  });
  return setCatalogFreshness(
    (payload.data || []).map(normalizeBook),
    payload.catalog_ttl_ms,
  );
}

export async function getRankings({
  gender = 1,
  kind = 1,
  type = 'view',
  limit = 10,
  page = 1,
} = {}) {
  let apiType = type;
  if (type === 'views') {
    apiType = 'view';
  } else if (type === 'votes') {
    apiType = 'vote';
  } else if (type === 'likes' || type === 'like') {
    apiType = 'like';
  }

  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.ranking, {
    view: 'card',
    gender,
    kind,
    type: apiType,
    limit,
    page,
  });
  return {
    books: setCatalogFreshness(
      (payload.data || []).map(normalizeBook),
      payload.catalog_ttl_ms,
    ),
    pagination: payload.pagination,
  };
}

function sessionFrom(payload: ApiPayload<RawRecord>) {
  const data = (payload.data || {}) as RawRecord;
  return {
    token: text(data.token) || text(data.access_token),
    user: normalizeUser((data.user as RawRecord | undefined) || data),
  };
}

export async function login(email: string, password: string) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.login,
    {},
    {method: 'POST', body: {email, password, device_name: 'Android Device'}},
  );
  return sessionFrom(payload);
}

export async function refreshAuth(refreshToken: string) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.refresh,
    {},
    {method: 'POST', body: {refresh_token: refreshToken}},
  );
  const data = (payload.data || {}) as RawRecord;
  return {
    token: text(data.token) || text(data.access_token),
    refreshToken: text(data.refresh_token),
    user:
      data.user && typeof data.user === 'object'
        ? normalizeUser(data.user as RawRecord)
        : undefined,
  };
}

export async function socialLogin(
  provider: 'google' | 'facebook' | 'apple',
  accessToken: string,
) {
  const endpoint =
    provider === 'google'
      ? API_ENDPOINTS.googleLogin
      : provider === 'facebook'
      ? API_ENDPOINTS.facebookLogin
      : API_ENDPOINTS.appleLogin;
  const payload = await requestJson<RawRecord>(
    endpoint,
    {},
    {method: 'POST', body: {access_token: accessToken, token: accessToken}},
  );
  const data = (payload.data || {}) as RawRecord;
  return {
    token: text(data.token) || text(data.access_token),
    user: normalizeUser((data.user as RawRecord | undefined) || data),
  };
}

export async function logout(token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.logout,
    {},
    {method: 'POST', token},
  );
}

export async function getProfile(token?: string) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.profile,
    {},
    {token},
  );
  return normalizeUser((payload.data || {}) as RawRecord);
}

export async function register(email: string, password: string, name?: string) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.register,
    {},
    {
      method: 'POST',
      body: {name, email, password, device_name: 'Android Device'},
    },
  );
  return sessionFrom(payload);
}

export async function forgotPassword(email: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.forgot,
    {},
    {method: 'POST', body: {email}},
  );
}

export async function resendVerify(email: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.resendVerify,
    {},
    {method: 'POST', token, body: {email}},
  );
}

export async function changePassword({
  currentPassword,
  password,
  token,
}: {
  currentPassword?: string;
  password: string;
  token?: string;
}) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.changePassword,
    {},
    {
      method: 'POST',
      token,
      body: {old_password: currentPassword, new_password: password},
    },
  );
}

export async function changeEmail(
  email: string,
  password: string,
  token?: string,
) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.accountSecurity,
    {},
    {method: 'POST', token, body: {email, current_password: password}},
  );
}

export async function destroyAccount(password: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.destroyAccount,
    {},
    {method: 'POST', token, body: {current_password: password}},
  );
}

export async function getBook(bookId: string) {
  if (bookId === demoBook.id) {
    return demoBook;
  }
  const payload = await requestJson<RawRecord>(
    `/books/${encodeURIComponent(bookId)}`,
  );
  return normalizeBook(payload.data || {});
}

const chapterCatalogCache = new Map<
  string,
  {chapters: Chapter[]; updatedAt: number}
>();
const chapterCatalogRequests = new Map<string, Promise<Chapter[]>>();

export function invalidateChapterCatalog(bookId: string) {
  chapterCatalogCache.delete(bookId);
  chapterCatalogRequests.delete(bookId);
}

export function getChapters(bookId: string): Promise<Chapter[]> {
  const cached = chapterCatalogCache.get(bookId);
  if (cached && Date.now() - cached.updatedAt < 60000) {
    return Promise.resolve(cached.chapters);
  }
  const pending = chapterCatalogRequests.get(bookId);
  if (pending) {
    return pending;
  }
  const request: Promise<Chapter[]> = fetchChapterCatalog(bookId)
    .then(chapters => {
      if (chapterCatalogRequests.get(bookId) !== request) return chapters;
      chapterCatalogCache.set(bookId, {chapters, updatedAt: Date.now()});
      while (chapterCatalogCache.size > 6) {
        chapterCatalogCache.delete(
          chapterCatalogCache.keys().next().value as string,
        );
      }
      return chapters;
    })
    .finally(() => {
      if (chapterCatalogRequests.get(bookId) === request) {
        chapterCatalogRequests.delete(bookId);
      }
    });
  chapterCatalogRequests.set(bookId, request);
  return request;
}

async function fetchChapterCatalog(bookId: string) {
  if (bookId === demoBook.id) {
    return [demoChapter];
  }
  const chapters: Chapter[] = [];
  let page = 1;
  while (page <= 1000) {
    const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.chapters, {
      view: 'compact',
      book_id: bookId,
      'filter[book_id]': bookId,
      'filter[type]': 'published',
      limit: 1000,
      page,
    });
    payloadList(payload, 'chapters').forEach(item => {
      chapters.push(normalizeChapter(item, bookId, chapters.length));
    });
    const next = payload.pagination?.next;
    if (!next || next <= page) {
      break;
    }
    page = next;
  }
  return chapters.sort((a, b) => a.index - b.index);
}

export async function getGenres() {
  return requestJson<RawRecord[]>(API_ENDPOINTS.genres);
}

export async function getTags() {
  return requestJson<RawRecord[]>(API_ENDPOINTS.tags);
}

export async function getBookmarks(token?: string) {
  const books: Book[] = [];
  const seenBookIds = new Set<string>();
  let page = 1;

  while (page <= 100) {
    const payload = await requestJson<RawRecord[]>(
      API_ENDPOINTS.bookmarks,
      {page, limit: 30},
      {token},
    );
    const bookmarks = payloadList(payload, 'bookmarks');
    const records = bookmarks.length
      ? bookmarks
      : payloadList(payload, 'books');

    records.forEach(item => {
      const book = {
        ...normalizeBook(item),
        isFavorite: true,
        following: true,
      };
      if (!seenBookIds.has(book.id)) {
        seenBookIds.add(book.id);
        books.push(book);
      }
    });

    const current = payload.pagination?.current || page;
    const next = payload.pagination?.next;
    const last = payload.pagination?.last;
    if (next) {
      page = next;
    } else if (last && current < last) {
      page = current + 1;
    } else {
      break;
    }
  }

  return books;
}

export async function addBookmark(bookId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.bookmarks,
    {},
    {method: 'POST', token, body: {book_id: bookId}},
  );
}

export async function removeBookmark(bookId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.bookmarks,
    {},
    {method: 'DELETE', token, body: {book_id: bookId}},
  );
}

export async function getReadings(token?: string) {
  return requestJson<RawRecord[]>(API_ENDPOINTS.readings, {}, {token});
}

function normalizeReadingEntry(item: RawRecord) {
  const book = normalizeBook(item);
  const rawBook =
    item.book && typeof item.book === 'object'
      ? (item.book as RawRecord)
      : item;
  const chapterId =
    text(item.chapter_id) ||
    text(item.current_chapter_id) ||
    text(item.currentChapterId) ||
    text(item.bookmarked_chapter_id) ||
    text(item.bookmarkedChapterId) ||
    text(rawBook.chapter_id) ||
    text(rawBook.current_chapter_id) ||
    text(rawBook.currentChapterId) ||
    text(rawBook.bookmarked_chapter_id) ||
    text(rawBook.bookmarkedChapterId);
  const chapterIndex =
    Number(
      item.chapter_index ||
        item.current_chapter_index ||
        item.currentChapterIndex ||
        item.bookmarked_chapter_index ||
        item.bookmarkedChapterIndex ||
        rawBook.chapter_index ||
        rawBook.current_chapter_index ||
        rawBook.currentChapterIndex ||
        rawBook.bookmarked_chapter_index ||
        rawBook.bookmarkedChapterIndex,
    ) || undefined;
  const rawScrollPercent = Number(item.scroll_percent);
  const rawScrollOffset = Number(item.scroll_offset);
  const scrollPercent =
    Number.isFinite(rawScrollPercent) && rawScrollPercent >= 0
      ? rawScrollPercent <= 1
        ? rawScrollPercent
        : rawScrollPercent <= 100
        ? rawScrollPercent / 100
        : undefined
      : undefined;
  const scrollOffset =
    Number.isFinite(rawScrollOffset) && rawScrollOffset > 0
      ? rawScrollOffset
      : rawScrollPercent > 100
      ? rawScrollPercent
      : 0;
  return {
    book,
    progress: chapterId
      ? ({
          bookId: book.id,
          chapterId,
          chapterIndex,
          scrollOffset,
          scrollPercent,
          updatedAt:
            text(item.updated_at) ||
            text(item.last_reading_time) ||
            new Date().toISOString(),
        } as ReadingProgress)
      : undefined,
  };
}

export async function getReadingEntries(token?: string) {
  const entries: ReturnType<typeof normalizeReadingEntry>[] = [];
  const seenBookIds = new Set<string>();
  let page = 1;

  while (page <= 100) {
    const payload = await requestJson<RawRecord[]>(
      API_ENDPOINTS.readings,
      {page, limit: 30},
      {token},
    );
    const readings = payloadList(payload, 'readings');
    const records = readings.length ? readings : payloadList(payload, 'books');

    records.forEach(item => {
      const entry = normalizeReadingEntry(item);
      if (!seenBookIds.has(entry.book.id)) {
        seenBookIds.add(entry.book.id);
        entries.push(entry);
      }
    });

    const current = payload.pagination?.current || page;
    const next = payload.pagination?.next;
    const last = payload.pagination?.last;
    if (next) {
      page = next;
    } else if (last && current < last) {
      page = current + 1;
    } else {
      break;
    }
  }

  return entries;
}

export async function getReadingBooks(token?: string) {
  return (await getReadingEntries(token)).map(item => item.book);
}

export async function syncReading({
  bookId,
  chapterId,
  scrollOffset,
  scrollPercent,
  updatedAt,
  token,
}: {
  bookId: string;
  chapterId: string;
  scrollOffset: number;
  scrollPercent?: number;
  updatedAt?: string;
  token?: string;
}) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.readings,
    {},
    {
      method: 'POST',
      token,
      body: {
        book_id: bookId,
        chapter_id: chapterId,
        scroll_offset: scrollOffset,
        scroll_percent: scrollPercent,
        updated_at: updatedAt,
      },
    },
  );
}

export async function getComments(
  bookId: string,
  limit = 20,
  chapterId?: string,
) {
  const query: Record<string, string | number | undefined> = {
    limit,
  };
  if (chapterId) {
    query.chapter_id = chapterId;
    query['filter[object_id]'] = chapterId;
    query['filter[object_type]'] = 'Chapter';
  } else {
    query.book_id = bookId;
    query['filter[object_id]'] = bookId;
    query['filter[object_type]'] = 'Book';
  }
  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.comments, query);
  return payloadList(payload, 'comments').map(normalizeComment);
}

export async function postComment({
  bookId,
  chapterId,
  body,
  token,
}: {
  bookId: string;
  chapterId?: string;
  body: string;
  token?: string;
}) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.comments,
    {},
    {
      method: 'POST',
      token,
      body: {
        book_id: bookId,
        chapter_id: chapterId,
        content: body,
        object_id: chapterId || bookId,
        object_type: chapterId ? 'Chapter' : 'Book',
      },
    },
  );
  return normalizeComment((payload.data || {}) as RawRecord);
}

export async function getReviews(bookId: string, limit = 20) {
  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.reviews, {
    book_id: bookId,
    limit,
  });
  return payloadList(payload, 'reviews').map(normalizeReview);
}

export async function postReview({
  bookId,
  body,
  score,
  characterScore,
  worldScore,
  storyScore,
  token,
}: {
  bookId: string;
  body: string;
  score: number;
  characterScore?: number;
  worldScore?: number;
  storyScore?: number;
  token?: string;
}) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.reviews,
    {},
    {
      method: 'POST',
      token,
      body: {
        book_id: bookId,
        content: body,
        score_overall: score,
        score_character: characterScore ?? score,
        score_world: worldScore ?? score,
        score_story: storyScore ?? score,
      },
    },
  );
  return normalizeReview((payload.data || {}) as RawRecord);
}

export async function getSuggestedBooks(bookId: string, limit = 10) {
  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.suggests, {
    view: 'card',
    book_id: bookId,
    limit,
  });
  return payloadList(payload, 'books').map(normalizeBook);
}

export async function followBook(bookId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.subscriptions,
    {},
    {method: 'POST', token, body: {book_id: bookId}},
  );
}

export async function unfollowBook(bookId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.subscriptions,
    {book_id: bookId},
    {method: 'DELETE', token},
  );
}

export async function voteBook(
  bookId: string,
  token?: string,
  ballotsCount = 1,
) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.votes,
    {},
    {
      method: 'POST',
      token,
      body: {book_id: bookId, ballots_count: ballotsCount},
    },
  );
}

export async function unlockChapter(chapterId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.unlocks,
    {},
    {method: 'POST', token, body: {chapter_id: chapterId}},
  );
}

export async function likeTarget({
  targetId,
  targetType,
  token,
}: {
  targetId: string;
  targetType: 'chapter' | 'comment' | 'review' | 'book';
  token?: string;
}) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.likes,
    {},
    {
      method: 'POST',
      token,
      body:
        targetType === 'chapter'
          ? {chapter_id: targetId}
          : {likeable_id: targetId, likeable_type: targetType},
    },
  );
}

export async function getFaqs() {
  const payload = await requestJson<RawRecord[]>(API_ENDPOINTS.faqs);
  return (payload.data || []).map(normalizeFaq);
}

export async function getAppConfig() {
  return requestJson<RawRecord>(API_ENDPOINTS.init);
}

export async function getGifts() {
  return requestJson<RawRecord[]>(API_ENDPOINTS.gifts);
}

export async function getBookOptions() {
  return requestJson<{facets?: Record<string, string[]>}>(
    API_ENDPOINTS.options,
  );
}

export async function getBookRanks(bookId: string) {
  return requestJson<RawRecord[]>(API_ENDPOINTS.ranks, {
    'filter[book_id]': bookId,
  });
}

export async function getBookFans(bookId: string) {
  return requestJson<RawRecord[]>(API_ENDPOINTS.fans, {
    'filter[book_id]': bookId,
  });
}

export async function donateGift({
  bookId,
  gift,
  quantity = 1,
  token,
}: {
  bookId: string;
  gift: string;
  quantity?: number;
  token?: string;
}) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.donate,
    {},
    {
      method: 'POST',
      token,
      body: {book_id: bookId, gift_type: gift, amount: quantity},
    },
  );
}

export async function submitRating({
  bookId,
  chapterId,
  score,
  token,
}: {
  bookId: string;
  chapterId?: string;
  score: number;
  token?: string;
}) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.ratings,
    {},
    {
      method: 'POST',
      token,
      body: {book_id: bookId, chapter_id: chapterId, rate: score},
    },
  );
}

export async function reportContent({
  bookId,
  chapterId,
  reason,
  token,
}: {
  bookId?: string;
  chapterId?: string;
  reason: string;
  token?: string;
}) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.reports,
    {},
    {
      method: 'POST',
      token,
      body: {book_id: bookId, chapter_id: chapterId, reason},
    },
  );
}

export async function getMissions(token?: string) {
  const payload = await requestJson<RawRecord[]>(
    API_ENDPOINTS.missions,
    {},
    {token},
  );
  return payloadList(payload, 'tasks').map(normalizeMission);
}

export async function claimTask(taskId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.claimTask,
    {},
    {method: 'POST', token, body: {task_id: taskId}},
  );
}

export async function getNotifications(token?: string) {
  const payload = await requestJson<RawRecord[]>(
    API_ENDPOINTS.notifications,
    {},
    {token},
  );
  return (payload.data || []).map(normalizeNotification);
}

export async function getTransactions(token?: string) {
  const payload = await requestJson<RawRecord[]>(
    API_ENDPOINTS.transactions,
    {},
    {token},
  );
  return payloadList(payload, 'transactions').map(normalizeTransaction);
}

export async function getLoginSessions(token?: string) {
  const payload = await requestJson<RawRecord[]>(
    API_ENDPOINTS.loginSessions,
    {},
    {token},
  );
  return payloadList(payload, 'devices').map(normalizeLoginSession);
}

export async function deleteLoginSession(deviceId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.accountDevices,
    {},
    {method: 'DELETE', token, body: {device_id: deviceId}},
  );
}

export async function getTickets(token?: string) {
  const payload = await requestJson<RawRecord[]>(
    API_ENDPOINTS.tickets,
    {},
    {token},
  );
  return payloadList(payload, 'tickets').map(normalizeTicket);
}

export async function createTicket({
  title,
  body,
  token,
}: {
  title: string;
  body: string;
  token?: string;
}) {
  const payload = await requestJson<RawRecord>(
    API_ENDPOINTS.tickets,
    {},
    {method: 'POST', token, body: {subject: title, content: body}},
  );
  return normalizeTicket((payload.data || {}) as RawRecord);
}

export async function getChatRooms(token?: string) {
  const payload = await requestJson<RawRecord[]>(
    API_ENDPOINTS.chatRooms,
    {},
    {token},
  );
  return (payload.data || []).map(normalizeChatRoom);
}

export async function getBalance(token?: string) {
  return requestJson<RawRecord>(API_ENDPOINTS.balance, {}, {token});
}

export async function getBallot(token?: string) {
  return requestJson<RawRecord>(API_ENDPOINTS.ballot, {}, {token});
}

export async function exchangeBalance(amount: number, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.exchangeBalance,
    {},
    {method: 'POST', token, body: {amount}},
  );
}

export async function upgradeAccount(plan: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.upgrade,
    {},
    {method: 'POST', token, body: {plan}},
  );
}

export async function redeemReward(code: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.redeem,
    {},
    {method: 'POST', token, body: {code}},
  );
}

export async function updateUserSettings(
  settings: Record<string, unknown>,
  token?: string,
) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.userSettings,
    {},
    {method: 'PATCH', token, body: settings},
  );
}

export async function uploadAttachment(formData: FormData, token?: string) {
  return postFile<RawRecord>(API_ENDPOINTS.attachments, formData, token);
}

export async function getPublicProfile(userId: string, token?: string) {
  const payload = await requestJson<RawRecord>(
    `${API_ENDPOINTS.users}/${encodeURIComponent(userId)}`,
    {},
    {token},
  );
  return normalizeUser((payload.data || {}) as RawRecord);
}

export async function impersonateUser(userId: string, token?: string) {
  return requestJson<RawRecord>(
    API_ENDPOINTS.impersonate,
    {},
    {method: 'POST', token, body: {user_id: userId}},
  );
}

export async function getChapter(
  bookId: string,
  chapterId: string,
  token?: string,
) {
  if (bookId === demoBook.id || chapterId === demoChapter.id) {
    return demoChapter;
  }
  const payload = await requestJson<RawRecord>(
    `/chapters/${encodeURIComponent(chapterId)}`,
    {},
    {token},
  );
  const chapter = normalizeChapter(payload.data || {}, bookId);
  if (chapter.encryptedContent) {
    chapter.content = decryptNovelFeverContent(chapter.encryptedContent);
  }
  return chapter;
}
