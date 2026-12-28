import {randomUUID} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {mkdir, readdir, stat, unlink} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Worker} from 'node:worker_threads';
import Busboy from 'busboy';
import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {required} from './auth.js';
import {commitImport, planImport} from './epubImport.js';
import {assert, HttpError, ok} from './utils.js';

const maxSize = 50 * 1024 * 1024;
const ttl = 10 * 60 * 1000;
const directory = resolve('runtime/epub');
const remove = path =>
  unlink(path).catch(error => {
    if (error.code !== 'ENOENT') console.error('EPUB temporary file cleanup failed', error.code);
  });
async function setup() {
  await mkdir(directory, {recursive: true, mode: 0o700});
  for (const name of await readdir(directory)) {
    if (!/^[a-f0-9-]{36}\.(epub|jsonl)$/.test(name)) continue;
    const path = join(directory, name);
    const info = await stat(path).catch(() => null);
    if (info && Date.now() - info.mtimeMs > ttl * 2) await remove(path);
  }
}

async function upload(req, input) {
  assert(req.is('multipart/form-data'), 415, 'Vui lòng chọn tệp EPUB.');
  assert(!(Number(req.headers['content-length']) > maxSize + 65536), 413, 'Chỉ hỗ trợ EPUB tối đa 50 MB.');
  let form;
  try {
    form = Busboy({headers: req.headers, limits: {files: 1, fields: 0, parts: 2, fileSize: maxSize + 1}});
  } catch {
    throw new HttpError(400, 'Dữ liệu tải lên không hợp lệ.');
  }
  let invalid = false,
    tooBig = false,
    writing,
    failed;
  for (const event of ['fieldsLimit', 'filesLimit', 'partsLimit'])
    form.on(event, () => {
      invalid = true;
    });
  form.on('file', (field, stream, info) => {
    if (field !== 'file' || !/\.epub$/i.test(info.filename || '')) {
      invalid = true;
      stream.resume();
      return;
    }
    stream.on('limit', () => {
      tooBig = true;
    });
    writing = pipeline(stream, createWriteStream(input, {flags: 'wx', mode: 0o600})).catch(error => {
      failed = error;
      form.destroy(error);
    });
  });
  const aborted = () => form.destroy(new Error('Upload interrupted'));
  req.once('aborted', aborted);
  try {
    await new Promise((resolve, reject) => {
      form.once('error', reject);
      form.once('close', resolve);
      req.pipe(form);
    });
  } catch {
    invalid = true;
  } finally {
    req.off('aborted', aborted);
    await writing;
  }
  assert(!tooBig, 413, 'Chỉ hỗ trợ EPUB tối đa 50 MB.');
  assert(writing && !invalid && !failed, 422, 'Hãy chọn một tệp .epub hợp lệ.');
}

function parse(input, output) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./epub.js', import.meta.url), {
      workerData: {task: 'epub', input, output},
      resourceLimits: {maxOldGenerationSizeMb: 256},
    });
    const timer = setTimeout(() => {
      reject(new HttpError(422, 'EPUB quá phức tạp. Hãy thử tách thành các tập nhỏ hơn.'));
      void worker.terminate();
    }, 90000);
    worker.once('message', result => {
      if (result.error) reject(new HttpError(result.status, result.error));
      else resolve(result.book);
    });
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new HttpError(422, 'Không thể phân tích EPUB này.'));
    });
  });
}

export const epub = Router();
const pending = new Map();
let running = 0,
  ready;
function discard(key) {
  const record = pending.get(key);
  if (!record) return;
  clearTimeout(record.timer);
  pending.delete(key);
  return remove(record.file);
}
function getPending(req) {
  const record = pending.get(req.params.key);
  assert(
    record && record.userId === req.user.id && record.sessionId === req.user.session_id,
    404,
    'Lượt nhập đã hết hạn. Vui lòng chọn lại tệp.',
  );
  return record;
}
epub.use('/imports/epub', required);
epub.post(
  '/imports/epub',
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 15,
    keyGenerator: req => String(req.user.id),
    handler: (_req, res) =>
      res.status(429).json({success: false, message: 'Bạn nhập quá nhiều tệp. Hãy thử lại sau.'}),
  }),
  async (req, res) => {
    assert(
      running < 2 && pending.size + running < 8,
      503,
      'Máy chủ đang xử lý các tệp khác. Hãy thử lại sau ít phút.',
    );
    running++;
    const key = randomUUID(),
      input = join(directory, key + '.epub'),
      file = join(directory, key + '.jsonl');
    try {
      ready ??= setup().catch(error => {
        ready = undefined;
        throw error;
      });
      await ready;
      await upload(req, input);
      const book = await parse(input, file);
      const plan = await planImport(book, req.user.id);
      if (res.destroyed) return;
      for (const [old, record] of pending) if (record.sessionId === req.user.session_id) await discard(old);
      const timer = setTimeout(() => void discard(key), ttl);
      timer.unref();
      pending.set(key, {file, book, plan, timer, userId: req.user.id, sessionId: req.user.session_id});
      const {title, author, count, existing, action} = plan;
      ok(res, {key, title, author, count, existing, action});
    } finally {
      running--;
      await remove(input);
      if (!pending.has(key)) await remove(file);
    }
  },
);
epub.delete('/imports/epub/:key', async (req, res) => {
  getPending(req);
  await discard(req.params.key);
  ok(res);
});
epub.post('/imports/epub/:key/confirm', async (req, res) => {
  const record = getPending(req);
  assert(req.body.action === record.plan.action, 409, 'Hãy xác nhận đúng phương án nhập truyện.');
  assert(running < 2, 503, 'Máy chủ đang bận. Vui lòng thử lại.');
  running++;
  pending.delete(req.params.key);
  clearTimeout(record.timer);
  try {
    ok(res, await commitImport(record, req.user));
  } finally {
    running--;
    await remove(record.file);
  }
});
