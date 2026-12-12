import {createHash} from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const assert = (condition, status, message) => {
  if (!condition) throw new HttpError(status, message);
};
export const hash = value => createHash('sha256').update(value).digest('hex');
export const json = value => typeof value === 'string' ? JSON.parse(value) : value;
export const ok = (res, data = {}, extra = {}) => res.json({success: true, data, ...extra});
export function id(value, kind = 'book') {
  const raw = String(value ?? '').replace(`macthu-${kind}-`, '');
  assert(/^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)), 400, 'Mã truyện/chương không hợp lệ.');
  return Number(raw);
}
export const bookId = value => `macthu-book-${value}`;
export const chapterId = value => `macthu-chapter-${value}`;
export function pageOf(req, max = 100) {
  const page = Math.min(100000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const limit = Math.min(max, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  return {page, limit, offset: (page - 1) * limit};
}
export function pagination(total, {page, limit}) {
  const last = Math.max(1, Math.ceil(total / limit));
  return {current: page, next: page < last ? page + 1 : null, prev: page > 1 ? page - 1 : null, last, total, limit};
}
export function string(value, max = 5000, min = 1) {
  assert(typeof value === 'string', 422, 'Thiếu thông tin bắt buộc.');
  const result = value.trim();
  assert(result.length >= min && result.length <= max, 422, `Độ dài phải từ ${min} đến ${max} ký tự.`);
  return result;
}
export function number(value, min, max) {
  const n = Number(value);
  assert(Number.isFinite(n) && n >= min && n <= max, 422, `Giá trị phải từ ${min} đến ${max}.`);
  return n;
}
export const filter = (req, key) => req.query[`filter[${key}]`] ?? req.query[key];
