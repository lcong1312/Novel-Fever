import {afterEach, expect, it, jest} from '@jest/globals';
import {
  getChapter,
  getChapters,
  getRankings,
  findBooks,
  normalizeBook,
} from '../src/services/api';

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

it('requests book likes for the favorites ranking and preserves its count', async () => {
  const fetchMock = jest.fn<typeof fetch>().mockResolvedValue({
    ok: true,
    json: async () => ({data: [{id: 'liked-book', like_count: 7}]}),
  } as Response);
  global.fetch = fetchMock;
  const result = await getRankings({type: 'likes'});
  expect(String(fetchMock.mock.calls[0][0])).toContain('type=like&');
  expect(result.books[0].likeCount).toBe(7);
});

it('requests compact cards and keeps previews separate from full descriptions and personal state', async () => {
  const fetchMock = jest.fn<typeof fetch>().mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: [
        {
          id: 'card',
          title: 'Tên truyện',
          description_preview: 'Giới thiệu ngắn',
          view_count: 0,
        },
      ],
    }),
  } as Response);
  global.fetch = fetchMock;
  const result = await findBooks();
  expect(String(fetchMock.mock.calls[0][0])).toContain('view=card');
  expect(result.books[0]).toMatchObject({
    descriptionPreview: 'Giới thiệu ngắn',
    viewCount: 0,
  });
  expect(result.books[0].description).toBeUndefined();
  expect(result.books[0].following).toBeUndefined();
  expect(
    normalizeBook({id: 'full', description: 'Đầy đủ', following: false})
      .following,
  ).toBe(false);
});

it('loads later chapter pages rather than truncating the table of contents', async () => {
  const response = (data: object[], next: number | null) =>
    ({
      ok: true,
      json: async () => ({data, pagination: {next}}),
    } as Response);
  const fetchMock = jest
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      response([{id: 'macthu-chapter-1000', index: 1000}], 2),
    )
    .mockResolvedValueOnce(
      response([{id: 'macthu-chapter-1001', index: 1001}], null),
    );
  global.fetch = fetchMock as typeof fetch;
  const chapters = await getChapters('macthu-book-1');
  expect(chapters.map(chapter => chapter.index)).toEqual([1000, 1001]);
  expect(String(fetchMock.mock.calls[1][0])).toContain('page=2');
});

it('reads UTF-8 plain text returned by the new API', async () => {
  global.fetch = jest.fn<typeof fetch>().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: {
        id: 'macthu-chapter-1',
        index: 1,
        name: 'Chương một',
        content: 'Nội dung tiếng Việt\n\nĐoạn văn tiếp theo.',
        content_format: 'plain',
      },
    }),
  } as Response);
  const chapter = await getChapter('macthu-book-1', 'macthu-chapter-1');
  expect(chapter.content).toContain('Nội dung tiếng Việt');
  expect(chapter.encryptedContent).toBeUndefined();
});

it('shares one in-flight chapter catalog request between screens', async () => {
  const fetchMock = jest.fn<typeof fetch>().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [{id: 'shared-chapter', index: 1}],
      pagination: {next: null},
    }),
  } as Response);
  global.fetch = fetchMock;
  const [first, second] = await Promise.all([
    getChapters('shared-book'),
    getChapters('shared-book'),
  ]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(first).toBe(second);
});
