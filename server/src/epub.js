import {posix} from 'node:path';
import {crc32} from 'node:zlib';
import {open} from 'node:fs/promises';
import {isMainThread, parentPort, workerData} from 'node:worker_threads';
import {openPromise} from 'yauzl';
import {SaxesParser} from 'saxes';
import {Parser} from 'htmlparser2';
import {decodeCover} from './epubCover.js';
import {assert, hash, HttpError} from './utils.js';

const MiB = 1024 * 1024;
const clean = s =>
  String(s || '')
    .normalize('NFC')
    .replace(/[\u200b\ufeff]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
const numbered = /^(?:chương|chapter|hồi)\s*\d+(?:\s*[:：.–—-]\s*|\s+|$)/iu;
const plainTitle = s => clean(s).replace(numbered, '').trim();
export function chapterSignature({title, content}) {
  return hash(JSON.stringify([plainTitle(title).toLowerCase(), clean(content)]));
}

function relative(path, href) {
  const name = decodeURIComponent(href.split('#')[0].split('?')[0]);
  assert(!/^(?:\/|[a-z]+:)|[\\\0]/i.test(name), 422, 'Đường dẫn trong EPUB không hợp lệ.');
  const result = name ? posix.join(posix.dirname(path), name) : path;
  assert(!result.startsWith('../'), 422, 'Đường dẫn nằm ngoài sách.');
  return result.normalize('NFC');
}

// Optional artwork may point outside the archive. Never fetch it or resolve it on disk.
function artwork(path, href) {
  if (!href) return;
  try {
    return relative(path, href);
  } catch (error) {
    if (!(error instanceof HttpError || error instanceof URIError)) throw error;
  }
}

// Only read named resources from the ZIP. No extraction to publisher-supplied paths.
async function resources(zip) {
  const entries = new Map();
  let size = 0,
    readSize = 0;
  assert(zip.entryCount <= 30000, 413, 'EPUB chứa quá nhiều tệp.');
  for await (const entry of zip.eachEntry()) {
    const name = entry.fileName.normalize('NFC');
    size += entry.uncompressedSize;
    assert(size <= 256 * MiB, 413, 'Dung lượng EPUB sau giải nén vượt 256 MB.');
    assert(!entries.has(name) && !entry.isEncrypted(), 422, 'EPUB bị mã hóa hoặc chứa tên tệp trùng.');
    entries.set(name, entry);
  }
  return async (name, limit = 8 * MiB, binary = false) => {
    const entry = entries.get(name);
    assert(entry, 422, 'EPUB thiếu tệp cấu trúc hoặc nội dung chương.');
    assert(
      entry.uncompressedSize <= limit && readSize + entry.uncompressedSize <= 256 * MiB,
      413,
      'Nội dung trong EPUB quá lớn.',
    );
    readSize += entry.uncompressedSize;
    const data = [];
    for await (const chunk of await zip.openReadStreamPromise(entry)) data.push(chunk);
    const bytes = Buffer.concat(data);
    assert(
      bytes.length === entry.uncompressedSize && crc32(bytes) === entry.crc32,
      422,
      'Tệp EPUB bị lỗi dữ liệu.',
    );
    if (binary) return bytes;
    const encoding =
      bytes[0] === 0xff && bytes[1] === 0xfe
        ? 'utf-16le'
        : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
    return new TextDecoder(encoding, {fatal: true}).decode(bytes);
  };
}

function xml(source, visit) {
  const parser = new SaxesParser();
  const local = name => name.split(':').pop().toLowerCase();
  const parents = [];
  parser.on('opentag', tag => {
    assert(parents.length < 100, 422, 'Cấu trúc EPUB quá sâu.');
    const name = local(tag.name);
    parents.push({
      name,
      attrs: tag.attributes,
      text: '',
      description: name === 'description' || parents.at(-1)?.description,
    });
  });
  const text = value => {
    if (parents.length) parents.at(-1).text += value;
  };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => {
    const {name, attrs, text: value} = parents.pop();
    const parent = parents.at(-1);
    if (parent?.description && !ignored.test(name)) parent.text += ' ' + value + ' ';
    visit(name, attrs, clean(value), parent);
  });
  parser.write(source).close();
}

function publication(source, path) {
  const book = {title: '', author: '', description: '', genres: '', status: ''},
    items = new Map(),
    images = new Map(),
    subjects = new Set(),
    spine = [],
    skip = new Set();
  let ncx, nav, coverId, coverImage, namedCover, guideCover, titlePage, infoPage;
  xml(source, (name, a, text, parent) => {
    if (parent?.name === 'metadata') {
      if (name === 'title' && !book.title) book.title = text;
      if (name === 'creator' && !book.author) book.author = text;
      if (name === 'subject' && text) subjects.add(text);
      const key = name === 'meta' ? (a.name || a.property || '').toLowerCase() : name;
      if (key === 'cover') coverId = a.content || text;
      if (!book.description && /^(?:(?:dc|dcterms):)?description$/.test(key)) {
        book.description = pageText(a.content || text)
          .lines.map(line => line.value)
          .join('\n\n')
          .slice(0, 16000);
      }
    }
    if (name === 'item' && parent?.name === 'manifest') {
      if (/^image\//i.test(a['media-type']) || /\.(?:jpe?g|png|webp|gif)$/i.test(a.href)) {
        const file = artwork(path, a.href);
        if (!file) return;
        images.set(a.id, file);
        if (a.properties?.split(/\s+/).includes('cover-image')) coverImage = file;
        if (/^cover[-_]?image$|^cover$/i.test(a.id) || /^cover(?:[-_]image)?\./i.test(posix.basename(file)))
          namedCover ||= file;
        return;
      }
      if (!/html|ncx/.test(a['media-type'] || '') && !/\.(x?html?|ncx)$/i.test(a.href)) return;
      const file = relative(path, a.href);
      items.set(a.id, file);
      if (/^(?:cover|titlepage)\.x?html?$/i.test(posix.basename(file))) titlePage ||= file;
      if (/^(?:info|introduction|synopsis)\.x?html?$/i.test(posix.basename(file))) infoPage ||= file;
      if (a.properties?.split(/\s+/).includes('nav')) {
        nav = file;
        skip.add(file);
      }
      if (a['media-type'] === 'application/x-dtbncx+xml') {
        ncx = file;
        skip.add(file);
      }
    }
    if (name === 'reference' && /^(toc|cover|title-page|copyright-page)$/i.test(a.type)) {
      const file = artwork(path, a.href);
      if (!file) return;
      skip.add(file);
      if (/^cover$/i.test(a.type)) guideCover = file;
      if (/^title-page$/i.test(a.type)) titlePage = file;
    }
    if (name === 'itemref' && parent?.name === 'spine' && a.linear !== 'no') spine.push(a.idref);
  });
  assert(
    book.title && book.title.length <= 512 && book.author.length <= 255,
    422,
    'Tên truyện hoặc tác giả trong EPUB không hợp lệ.',
  );
  book.genres = [...subjects].join(', ').slice(0, 255);
  const pages = new Set([guideCover, items.get(coverId), titlePage].filter(Boolean));
  const files = spine.map(id => {
    assert(items.has(id), 422, 'Danh sách chương EPUB chứa tài liệu không hỗ trợ.');
    return items.get(id);
  });
  if (infoPage && !files.includes(infoPage)) pages.add(infoPage);
  return {
    book,
    nav,
    ncx,
    pages,
    covers: [coverImage, images.get(coverId), guideCover, namedCover],
    files: files.filter(path => !skip.has(path) && !pages.has(path)),
  };
}

// EPUB 2 uses NCX, EPUB 3 uses a navigation document. The spine defines reading order.
async function contents(read, {nav, ncx}) {
  const labels = new Map();
  function add(path, href, title) {
    if (!href || !title || /^(?:[a-z]+:|\/)/i.test(href)) return;
    const file = relative(path, href),
      anchor = decodeURIComponent(href.split('#')[1] || '');
    if (!labels.has(file)) labels.set(file, new Map());
    labels.get(file).set(anchor, clean(title));
  }
  if (ncx) {
    let title;
    xml(await read(ncx), (name, a, text) => {
      if (name === 'text') title = text;
      if (name === 'content') add(ncx, a.src, title);
    });
  }
  if (nav) {
    let active = false,
      href,
      label = '';
    new Parser({
      onopentag(tag, a) {
        if (tag === 'nav') active = !a['epub:type'] || a['epub:type'].split(/\s+/).includes('toc');
        if (active && tag === 'a') {
          href = a.href;
          label = '';
        }
      },
      ontext(text) {
        if (href) label += text;
      },
      onclosetag(tag) {
        if (tag === 'nav') active = false;
        if (tag === 'a' && href) {
          add(nav, href, label);
          href = undefined;
        }
      },
    }).end(await read(nav));
  }
  return labels;
}

const blocks = /^(p|div|section|br|li|blockquote|hr|h[1-6]|tr|article|pre)$/;
const ignored = /^(head|script|style|svg|nav|noscript|aside|audio|video|template)$/;
function pageText(source, labels = new Map()) {
  const lines = [];
  let image,
    skip = 0,
    heading = false,
    line = '',
    anchor = '',
    title = '',
    inTitle = false,
    front = false,
    storyInfo = false;
  function flush() {
    const value = clean(line);
    if (value) {
      lines.push({value, heading, anchor});
      anchor = '';
    }
    line = '';
  }
  new Parser({
    onopentag(tag, a) {
      if (tag === 'title' && skip) inTitle = true;
      if (tag === 'body') {
        front = /\b(cover|toc|titlepage|copyright-page)\b/.test(a['epub:type'] || '');
        storyInfo = a.class?.split(/\s+/).includes('story-info');
      }
      if (tag === 'img' && !skip) image ||= a.src;
      if (tag === 'image') image ||= a['xlink:href'] || a.href;
      if (skip || ignored.test(tag) || 'hidden' in a) {
        skip++;
        return;
      }
      if (blocks.test(tag)) flush();
      if (/^h[1-6]$/.test(tag)) heading = true;
      if (a.id && labels.has(a.id)) {
        flush();
        anchor = labels.get(a.id);
      }
    },
    ontext(text) {
      if (inTitle) title += text;
      if (!skip) line += text;
    },
    onclosetag(tag) {
      if (tag === 'title') inTitle = false;
      if (skip) {
        skip--;
        return;
      }
      if (blocks.test(tag)) flush();
      if (/^h[1-6]$/.test(tag)) heading = false;
    },
  }).end(source);
  flush();
  return {lines, title, front, image, storyInfo};
}

// Some publishers put the blurb and a table of book details in the first
// spine document, leaving dc:description empty. Keep any following chapters.
function extractIntroduction(book, {lines, storyInfo}) {
  const index = lines
    .slice(0, 20)
    .findIndex(({value}) =>
      /^(?:giới thiệu truyện|giới thiệu sách|tóm tắt truyện|văn án|synopsis|giới thiệu)\s*[:：]?$/iu.test(
        value,
      ),
    );
  if (index < 0 && !storyInfo) return false;
  const prefix = index < 0 ? lines : lines.slice(0, index);
  if (prefix.some(line => numbered.test(line.value))) return false;
  const info = prefix.map(line => line.value).join(' ');
  if (!storyInfo && !/tác giả|thể loại|epub tạo bởi/iu.test(info) && !info.includes(book.title)) {
    if (index !== 0 || !lines[0].heading || /^giới thiệu\s*[:：]?$/iu.test(lines[0].value)) return false;
  }
  const genres = info.match(/thể loại\s*[:：]?\s*(.+?)(?=trạng thái|tình trạng|$)/iu)?.[1];
  const status = info.match(
    /(?:trạng thái|tình trạng)\s*[:：]?\s*(hoàn thành|đã hoàn|đang ra|đang cập nhật|tạm dừng|full)/iu,
  )?.[1];
  if (genres) book.genres ||= clean(genres).slice(0, 255);
  if (status) book.status ||= /^full$/i.test(status) ? 'Hoàn thành' : status;
  const next = lines.findIndex((line, i) => i > index && (line.anchor || numbered.test(line.value)));
  const intro = lines.splice(0, next < 0 ? lines.length : next);
  if (index >= 0)
    book.description ||= intro
      .slice(index + 1)
      .map(line => line.value)
      .join('\n\n')
      .slice(0, 16000);
  return true;
}

function chaptersFromPage(page, labels = new Map()) {
  const {lines, title, front} = page;
  if (front || !lines.length || /^(mục lục|table of contents|trang bìa|bìa)$/iu.test(lines[0].value))
    return [];
  const sections = [];
  let current;
  for (const [i, part] of lines.entries()) {
    const isTitle =
      part.value.length <= 512 &&
      ((part.heading && (i === 0 || !!part.anchor || numbered.test(part.value))) ||
        (i === 0 && (numbered.test(part.value) || part.value === labels.get(''))) ||
        (part.anchor && part.value === part.anchor));
    if (!current || part.anchor || isTitle) {
      const name = isTitle ? part.value : part.anchor || labels.get('') || title;
      if (current && !current.lines.length && isTitle) {
        current.title = name;
        continue;
      }
      current = {title: name, lines: []};
      sections.push(current);
    }
    if (!isTitle) current.lines.push(part.value);
  }
  return sections
    .filter(s => s.lines.length)
    .map(s => ({title: plainTitle(s.title), content: s.lines.join('\n\n')}));
}

async function optionalResource(read, name, binary) {
  try {
    return await read(name, 8 * MiB, binary);
  } catch {
    // Missing or corrupt optional artwork must not prevent a text import.
    return undefined;
  }
}

async function readFrontMatter(read, pub) {
  for (const name of pub.pages) {
    if (!/\.(?:x?html?|svg)$/i.test(name)) continue;
    const source = await optionalResource(read, name, false);
    if (!source) continue;
    const page = pageText(source);
    extractIntroduction(pub.book, page);
    pub.covers.push(artwork(name, page.image));
  }
  for (const path of new Set(pub.covers)) {
    if (!path || /\.x?html?$/i.test(path)) continue;
    const bytes = await optionalResource(read, path, true);
    if (!bytes) continue;
    const image = await decodeCover(bytes);
    if (image) return image;
  }
}

export async function parseEpub(input, output) {
  const zip = await openPromise(input, {autoClose: false, strictFileNames: true});
  try {
    const read = await resources(zip);
    let path;
    xml(await read('META-INF/container.xml', 256 * 1024), (name, a) => {
      if (name === 'rootfile' && !path) path = a['full-path'];
    });
    assert(path, 422, 'Không tìm thấy thông tin sách trong EPUB.');
    const pub = publication(await read(path), path);
    const labels = await contents(read, pub);
    const file = await open(output, 'wx', 0o600);
    const signatures = [];
    let total = 0;
    try {
      for (const name of pub.files) {
        if (/^(?:cover|titlepage|toc|copyright|nav)\.x?html?$/i.test(posix.basename(name))) continue;
        const page = pageText(await read(name), labels.get(name));
        if (!signatures.length || page.storyInfo) {
          const intro = extractIntroduction(pub.book, page);
          if (intro || page.front || !page.lines.length) pub.covers.push(artwork(name, page.image));
        }
        for (const chapter of chaptersFromPage(page, labels.get(name))) {
          const line = JSON.stringify(chapter) + '\n';
          const bytes = Buffer.byteLength(line);
          total += bytes;
          assert(
            signatures.length < 20000 && total <= 192 * MiB,
            413,
            'EPUB vượt quá 20.000 chương hoặc 192 MB nội dung.',
          );
          assert(
            chapter.title.length <= 512 && bytes < 768 * 1024,
            413,
            'Một chương quá lớn hoặc tiêu đề quá dài.',
          );
          await file.writeFile(line);
          signatures.push(chapterSignature(chapter));
        }
      }
    } finally {
      await file.close();
    }
    assert(signatures.length, 422, 'Không tìm thấy chương có nội dung trong EPUB.');
    const cover = await readFrontMatter(read, pub);
    return {...pub.book, cover, signatures};
  } finally {
    zip.close();
  }
}

if (!isMainThread && workerData?.task === 'epub') {
  try {
    parentPort.postMessage({book: await parseEpub(workerData.input, workerData.output)});
  } catch (error) {
    parentPort.postMessage({
      error: error instanceof HttpError ? error.message : 'Không đọc được EPUB. Hãy kiểm tra lại tệp.',
      status: error.status === 413 ? 413 : 422,
    });
  }
}
