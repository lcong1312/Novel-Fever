import {
  library,
  saveEntry,
  readPreference,
  remember,
  validBookId,
  validOffset,
} from './shelf.js?v=1';
import {speeds, playbackSpeed, speechSegments, stretch} from './speech.js?v=1';
const $ = s => document.querySelector(s),
  main = $('main'),
  audio = $('audio');
const esc = v =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const paths = {
  read: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  listen:
    'M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5q-2 0-2-2zM21 14h-4v7h2q2 0 2-2z',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  star: 'M10 2Q10 11 2 12q8 1 8 10 1-9 9-10-8-1-9-10M19 1v6m-3-3h6',
  clock: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  rank: 'M4 20v-8h4v8zm6 0V4h4v16zm6 0V9h4v11z',
};
const icon = k =>
  `<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const number = n => Number(n).toLocaleString('vi-VN');
const id = b => {
  const value = String(b.id).replace(/^macthu-book-/, '');
  if (!validBookId(value)) throw Error('Mã truyện không hợp lệ.');
  return value;
};
const fallbackCover = '/reader-icon.png?v=1';
const cover = (b, priority = false) => {
  const missing = b.has_local_cover === false;
  const url = missing ? fallbackCover : '/api/covers/' + id(b) + '?local=1';
  return (
    '<img ' +
    (missing ? 'class="default-cover" ' : '') +
    'src="' +
    url +
    '" alt="" decoding="async" ' +
    (priority ? 'fetchpriority="high"' : 'loading="lazy"') +
    '>'
  );
};
main.addEventListener(
  'error',
  e => {
    const image = e.target;
    if (
      image instanceof HTMLImageElement &&
      !image.classList.contains('default-cover')
    ) {
      image.classList.add('default-cover');
      image.src = fallbackCover;
    }
  },
  true,
);
const author = b =>
  esc(
    b.author_name && !/^đang cập nhật$/i.test(b.author_name)
      ? b.author_name
      : b.genres[0]?.name,
  );
const card = b =>
  `<a class="card" href="#book/${id(b)}"><div>${cover(b)}<small>${number(
    b.chapter_count,
  )} chương</small></div><b>${esc(b.title)}</b><span>${author(b)}</span></a>`;
const grid = books =>
  books.length
    ? `<div class="grid">${books.map(card).join('')}</div>`
    : '<p>Chưa có truyện phù hợp.</p>';
let page, session;
let listeningBook, playbackContext;
const loginDialog = $('#login');
const loginForm = $('#login-form');
const activationMessage = 'Hãy liên hệ Zalo 8434333196 để kích hoạt tài khoản.';
let authenticated = false;
let accountVersion = 0;
const signout = $('#signout');
const accountChannel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('reader-session')
    : null;
try {
  sessionStorage.removeItem('voice-session');
} catch {
  /* Storage can be disabled. */
}

function setLogin(value) {
  accountVersion++;
  authenticated = value;
  signout.hidden = !value;
  if (!value) {
    stop();
    clearHighlight();
    $('#voice')?.replaceChildren();
    if ($('#voice')) $('#voice').hidden = true;
    if ($('#play')) {
      $('#play').textContent = 'Nghe truyện';
      $('#status').textContent = '';
    }
  }
}
async function refreshLogin() {
  const version = ++accountVersion;
  try {
    const {data} = await api('/reader/session', null, null);
    if (version === accountVersion) setLogin(data.authenticated === true);
  } catch {
    /* Public reading also works without a session check. */
  }
}
if (accountChannel)
  accountChannel.onmessage = () => {
    setLogin(false);
    void refreshLogin();
  };
window.addEventListener('pageshow', event => {
  if (event.persisted) void refreshLogin();
});
signout.onclick = async () => {
  if (signout.disabled) return;
  signout.disabled = true;
  stop();
  try {
    await api('/reader/logout', {}, null);
    setLogin(false);
    accountChannel?.postMessage('changed');
  } catch {
    setLogin(true);
    if ($('#play')) $('#play').textContent = 'Nghe truyện';
    message(
      'Chưa đăng xuất được',
      'Hãy kiểm tra kết nối rồi bấm Đăng xuất lần nữa.',
    );
  } finally {
    signout.disabled = false;
  }
};
function message(title, text) {
  $('#message-title').textContent = title;
  $('#message-body').textContent = text;
  if (!$('#message').open) $('#message').showModal();
}
$('#dismiss').onclick = () => $('#message').close();
const activate = () => message('Kích hoạt nghe truyện', activationMessage);
$('#cancel-login').onclick = () => loginDialog.close();
loginDialog.oncancel = event => {
  if ($('#cancel-login').disabled) event.preventDefault();
};
loginDialog.onclose = () => loginForm.reset();
function promptLogin() {
  if (loginDialog.open) return;
  $('#login-error').textContent = '';
  loginDialog.showModal();
}
loginForm.onsubmit = async event => {
  event.preventDefault();
  const submit = loginForm.querySelector('[type=submit]');
  if (submit.disabled) return;
  const original = page;
  submit.disabled = true;
  $('#cancel-login').disabled = true;
  $('#login-error').textContent = '';
  try {
    const {data} = await api(
      '/reader/login',
      {
        email: loginForm.elements.email.value.trim(),
        password: loginForm.elements.password.value,
      },
      null,
    );
    setLogin(true);
    accountChannel?.postMessage('changed');
    if (!loginDialog.open || original !== page) return;
    loginDialog.close();
    if (data.isactive !== true) activate();
    else $('#play')?.click();
  } catch (error) {
    $('#login-error').textContent = error.message;
  } finally {
    submit.disabled = false;
    $('#cancel-login').disabled = false;
  }
};
function denied(error) {
  if (error.status === 401) {
    setLogin(false);
    promptLogin();
  } else if (error.status === 403) activate();
  else return false;
  return true;
}

async function request(path, options, signal, decode) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', cancel, {once: true});
  const timer = setTimeout(cancel, 25000);
  const privateRequest =
    path.startsWith('/tts/') ||
    ['/reader/login', '/reader/logout', '/reader/session'].includes(path);
  try {
    const response = await fetch('/api' + path, {
      ...options,
      credentials: privateRequest ? 'same-origin' : 'omit',
      redirect: 'error',
      headers: {
        ...(privateRequest ? {'X-Reader': '1'} : {}),
        ...options.headers,
      },
      signal: controller.signal,
    });
    const result = await decode(response);
    signal?.throwIfAborted();
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    if (error.status) throw error;
    throw Error('Không kết nối được máy chủ. Hãy thử lại.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
async function api(path, body, signal = page.signal) {
  const options = body
    ? {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      }
    : {};
  return request(path, options, signal, async response => {
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success)
      throw Object.assign(Error(result?.message || 'Không tải được dữ liệu.'), {
        status: response.status,
      });
    return result;
  });
}
function actions(b) {
  const saved = library[id(b)]?.offset || 0;
  const offset = saved < b.chapter_count ? saved : 0;
  const url = '#read/' + id(b) + '/' + offset;
  return `<div class="actions"><a class="btn" href="${url}">${icon('read')}${
    offset ? 'Đọc tiếp' : 'Đọc ngay'
  }</a><a class="btn alt" href="${url}/listen">${icon(
    'listen',
  )}Nghe truyện</a></div>`;
}
function hero(books, index) {
  const b = books[index];
  $('#hero').innerHTML = `<div class="scene">${cover(
    b,
    true,
  )}</div><div class="intro"><strong>${icon('star')} TRUYỆN NỔI BẬT</strong>
 <h1><a href="#book/${id(b)}">${esc(b.title)}</a></h1>
 <div class="meta">${author(b)} <i></i> ${esc(
    b.genres[0]?.name,
  )} <i></i> ${number(b.chapter_count)} chương</div>
 <p>${esc(b.description_preview)}</p>${actions(b)}</div>
 <div class="dots">${books
   .map(
     (_, i) =>
       `<button aria-label="Truyện nổi bật ${i + 1}" class="${
         index === i ? 'active' : ''
       }"></button>`,
   )
   .join('')}</div>
 <div class="arrows"><button aria-label="Trước">${icon(
   'left',
 )}</button><button aria-label="Sau">${icon('right')}</button></div>`;
  document
    .querySelectorAll('.dots button')
    .forEach((el, i) => (el.onclick = () => hero(books, i)));
  document
    .querySelectorAll('.arrows button')
    .forEach(
      (el, i) =>
        (el.onclick = () =>
          hero(books, (index + books.length + (i ? 1 : -1)) % books.length)),
    );
}
const booksPath = '/books?view=card&readable=1';
async function home() {
  const signal = page.signal;
  main.innerHTML =
    '<section id="hero"></section><div class="columns"><section id="latest"></section><aside></aside></div>';
  async function section(selector, path, show) {
    const region = $(selector);
    region.setAttribute('aria-busy', 'true');
    region.innerHTML = '<span class="loading">Đang tải…</span>';
    try {
      const {data} = await api(path, null, signal);
      if (!signal.aborted) show(data);
    } catch {
      if (signal.aborted) return;
      const retry = document.createElement('button');
      retry.textContent = 'Tải lại';
      retry.onclick = () => section(selector, path, show);
      region.replaceChildren(retry);
    } finally {
      region.removeAttribute('aria-busy');
    }
  }
  await Promise.all([
    section('#hero', '/books/featured', data => {
      if (data.length) hero(data, 0);
      else $('#hero').replaceChildren();
    }),
    section('#latest', booksPath + '&limit=10', fresh => {
      $('#latest').innerHTML = `<div class="heading"><h2>${icon(
        'clock',
      )}Mới cập nhật</h2><a href="#list">Xem tất cả ${icon(
        'arrow',
      )}</a></div>${grid(fresh)}`;
    }),
    section('aside', booksPath + '&sort=-view_count&limit=7', rank => {
      $('aside').innerHTML =
        `<div class="heading"><h2>${icon(
          'rank',
        )}Đọc nhiều</h2><a href="#rank">Xem tất cả ${icon('arrow')}</a></div>` +
        rank
          .map(
            (b, i) =>
              `<a class="row" href="#book/${id(b)}"><em>${i + 1}</em>${cover(
                b,
              )}<div><b>${esc(b.title)}</b><span>${author(b)}</span></div></a>`,
          )
          .join('');
    }),
  ]);
}
function paging(p, link) {
  return `<div class="pages">${
    p.prev ? `<a href="${link(p.prev)}">← Trước</a>` : ''
  } Trang ${p.current} / ${p.last} ${
    p.next ? `<a href="${link(p.next)}">Sau →</a>` : ''
  }</div>`;
}
async function browse(route, params) {
  const signal = page.signal;
  const rank = route === 'rank';

  const q = new URLSearchParams(params);
  const keyword = q.get('keyword') || '';
  $('input').value = keyword;
  const genre = q.get('genre') || '';
  const pageNum = Number(q.get('page')) || 1;
  const query = new URLSearchParams({
    keyword,
    genre,
    page: pageNum,
    sort: rank ? '-view_count' : '-new_chap_at',
    limit: 24,
  });
  const [result, genres] = await Promise.all([
    api(booksPath + '&' + query),
    api('/genres').catch(() => ({data: []})),
  ]);
  if (signal.aborted) return;
  main.innerHTML = `<div class="heading"><h2>${
    rank ? 'Xếp hạng lượt đọc' : keyword ? 'Kết quả tìm kiếm' : 'Kho truyện'
  }</h2><select aria-label="Thể loại"><option value="">Tất cả thể loại</option>${genres.data
    .map(
      g =>
        `<option ${genre === g.name ? 'selected' : ''}>${esc(g.name)}</option>`,
    )
    .join('')}</select></div>${grid(result.data)}${paging(
    result.pagination,
    n => {
      q.set('page', n);
      return '#' + route + '?' + q;
    },
  )}`;
  $('select').onchange = e => {
    q.set('genre', e.target.value);
    q.delete('page');
    location.hash = route + '?' + q;
  };
}
const chapters = (book, n) =>
  api('/chapters?view=compact&book_id=' + book + '&limit=100&page=' + n);
function title(c) {
  const name = (c.name || '')
    .trim()
    .replace(/^chương\s+\d+(?:\s*[:：.\-–—]\s*|\s+|$)/i, '');
  return 'Chương ' + c.index + (name ? ': ' + name : '');
}
async function detail(book, requestedGroup) {
  const offset = library[book]?.offset;
  let n = requestedGroup || Math.floor((offset ?? 0) / 100) + 1;
  const [info, firstPage] = await Promise.all([
    api('/books/' + book),
    chapters(book, n),
  ]);
  // Saved positions may point beyond the end of a replaced edition.
  n = Math.min(n, firstPage.pagination.last);
  const list =
    n === firstPage.pagination.current ? firstPage : await chapters(book, n);
  const b = info.data;
  document.title = b.title + ' · Đọc Truyện';
  main.innerHTML = `<section class="detail">${cover(b, true)}<div><h1>${esc(
    b.title,
  )}</h1><div class="meta">${author(b)} · ${number(
    b.chapter_count,
  )} chương · ${esc(b.status_name)}</div><p>${esc(b.description)}</p>${actions(
    b,
  )}<button id="save"></button></div></section>
 <div class="heading" id="toc"><h2>Mục lục</h2><select aria-label="Nhóm chương">${Array.from(
   {length: list.pagination.last},
   (_, i) =>
     `<option value="${i + 1}" ${n === i + 1 ? 'selected' : ''}>${
       i * 100 + 1
     } – ${Math.min((i + 1) * 100, list.pagination.total)}</option>`,
 ).join('')}</select></div>
 ${list.data
   .map(
     (c, i) =>
       `<a class="chapter" href="#read/${book}/${(n - 1) * 100 + i}">${esc(
         title(c),
       )}</a>`,
   )
   .join('')}`;
  const label = () =>
    ($('#save').textContent = library[book]?.saved
      ? '✓ Đã lưu · Bỏ lưu'
      : '+ Lưu vào tủ sách');
  label();
  $('#save').onclick = () => {
    if (!saveEntry(book, {book: b, saved: !library[book]?.saved}))
      message(
        'Tủ sách tạm thời',
        'Trình duyệt chưa cho phép lưu. Thay đổi chỉ có hiệu lực trong lần mở trang này.',
      );
    label();
  };
  $('select').onchange = e =>
    (location.hash = 'book/' + book + '/' + e.target.value);
  const current = $('.chapter[href="#read/' + book + '/' + offset + '"]');
  if (current) {
    current.setAttribute('aria-current', 'location');
    const marker = document.createElement('span');
    marker.textContent = 'Đang đọc';
    current.append(marker);
  }
  if (requestedGroup) {
    if (current) current.scrollIntoView({block: 'center'});
    else $('#toc').scrollIntoView();
  }
}
function clearHighlight() {
  document
    .querySelectorAll('.speaking')
    .forEach(el => el.classList.remove('speaking'));
}

function stop(keepListening = false) {
  session?.abort();
  session = null;
  if (!keepListening) {
    listeningBook = null;
    playbackContext?.close();
    playbackContext = null;
  }
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function listen(chapter, segments, start, nextChapter, parts) {
  stop(true);
  const current = new AbortController();
  session = current;
  const {signal} = current;
  const voice = $('#voice').value;
  const play = $('#play');
  const status = $('#status');
  const speed = $('#speed');
  const seek = $('#seek');
  const context = (playbackContext ??= new AudioContext());
  const buffers = new Map();
  const queue = [];
  let rate = playbackSpeed(speed.value);
  let nextBatch = start;
  let inFlight = 0;
  let downloading = 0;
  let position = start;
  let paused = false;
  let waiting = true;
  const aac = audio.canPlayType('audio/mp4; codecs="mp4a.40.2"');

  function finish(message) {
    if (session !== current) return;
    stop();
    play.textContent = 'Nghe truyện';
    status.textContent = message;
    clearHighlight();
  }

  // A buffered chapter may play for minutes without any new audio requests.
  const checkAccess = setInterval(async () => {
    try {
      await api('/tts/access', null, signal);
    } catch (error) {
      if (!signal.aborted)
        finish(denied(error) ? '' : 'Mất kết nối. Hãy nhấn nghe lại.');
    }
  }, 30000);
  signal.onabort = () => {
    clearInterval(checkAccess);
    speed.onchange = null;
    for (const {node} of queue) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
  };

  function highlight() {
    seek.value = position;
    status.textContent = `Đoạn ${position + 1}/${segments.length}`;
    clearHighlight();
    const part = parts[position][0];
    parts[position].forEach(el => el.classList.add('speaking'));
    const rect = part.getBoundingClientRect();
    if (rect.bottom > innerHeight - 150 || rect.top < 0)
      part.scrollIntoView({block: 'center', behavior: 'smooth'});
  }

  // Schedule on the audio clock. The ended callback only releases memory
  // and updates the display, so a busy UI cannot delay the next clip.
  function schedule(offset = 0) {
    if (signal.aborted) return;
    // Keep the remaining clips at their original speed until they are next.
    while (queue.length < 2 && buffers.has(position + queue.length)) {
      const buffer = buffers.get(position + queue.length);
      const node = context.createBufferSource();
      node.buffer = stretch(buffer, rate);
      node.connect(context.destination);
      const previous = queue[queue.length - 1];
      const time = Math.max(context.currentTime, previous?.end ?? 0);
      const end = time + node.buffer.duration - offset / rate;
      queue.push({node, time, end, offset});
      node.onended = () => {
        if (signal.aborted || queue[0]?.node !== node) return;
        queue.shift();
        buffers.delete(position);
        position++;
        if (position === segments.length) {
          if (nextChapter && !paused) {
            location.hash = nextChapter;
            return;
          }
          seek.value = 0;
          finish('Đã nghe hết chương');
          return;
        }
        schedule();
        if (queue.length) highlight();
        else {
          waiting = true;
          status.textContent = 'Đang tải đoạn tiếp…';
        }
        fill();
      };
      node.start(time, offset / rate);
      offset = 0;
    }
    if (waiting && queue.length) {
      waiting = false;
      play.textContent = paused ? 'Tiếp tục' : 'Tạm dừng';
      highlight();
    }
  }

  speed.onchange = () => {
    const first = queue[0];
    const offset = first
      ? first.offset + Math.max(0, context.currentTime - first.time) * rate
      : 0;
    rate = playbackSpeed(speed.value);
    for (const clip of queue.splice(0)) {
      clip.node.onended = null;
      clip.node.stop();
      clip.node.disconnect();
    }
    schedule(Math.min(offset, buffers.get(position)?.duration ?? 0));
  };

  async function toggle() {
    if (waiting && !queue.length && !paused) {
      finish('Đã dừng');
      return;
    }
    paused = !paused;
    current.paused = paused;
    play.textContent = paused ? 'Tiếp tục' : 'Tạm dừng';
    if (paused) await context.suspend();
    else await context.resume();
  }

  async function download(job, index) {
    const until = Date.now() + 120000;
    while (job.status !== 'ready') {
      if (Date.now() > until) throw Error('Tạo giọng quá lâu.');
      if (job.status === 'failed') throw Error('Tạo giọng thất bại');
      await delay(650);
      signal.throwIfAborted();
      job = (await api('/tts/jobs/' + job.id, null, signal)).data;
    }
    while (downloading >= 3) {
      await delay(60);
      signal.throwIfAborted();
    }
    downloading++;
    try {
      if (!/^\/tts\/audio\/[a-f0-9]{64}(?:\.m4a)?$/.test(job.audio_url))
        throw Error('Tệp âm thanh không hợp lệ.');
      const bytes = await request(
        job.audio_url,
        {cache: 'no-store'},
        signal,
        response => {
          if (!response.ok)
            throw Object.assign(Error('Lỗi tải âm thanh'), {
              status: response.status,
            });
          return response.arrayBuffer();
        },
      );
      const buffer = await context.decodeAudioData(bytes);
      signal.throwIfAborted();
      buffers.set(index, buffer);
      schedule();
    } finally {
      downloading--;
    }
  }

  async function prepare(index) {
    const texts = segments.slice(index, index + 4);
    const pending = new Set(texts.map((_, i) => index + i));
    let failures = 0;
    let format = aac ? 'aac' : 'wav';
    while (pending.size) {
      try {
        const indices = [...pending];
        const {data} = await api(
          '/tts/jobs/batch',
          {
            voice_id: voice,
            chapter_id: chapter.id,
            texts: indices.map(i => segments[i]),
            audio_format: format,
          },
          signal,
        );
        const results = await Promise.allSettled(
          data.map(async (job, i) => {
            await download(job, indices[i]);
            pending.delete(indices[i]);
          }),
        );
        signal.throwIfAborted();
        if (!pending.size) return;
        throw results.find(r => r.status === 'rejected').reason;
      } catch (error) {
        signal.throwIfAborted();
        if (error.status === 401 || error.status === 403) throw error;
        if (error.name === 'EncodingError') format = 'wav';
        // A failed future batch must not interrupt audio already in memory.
        if (waiting && ++failures >= 4) throw error;
        await delay(waiting ? 1200 : 4000);
        signal.throwIfAborted();
      }
    }
  }

  // Keep two batches ahead, even when the GPU completes them out of order.
  function fill() {
    while (
      !signal.aborted &&
      inFlight < 2 &&
      nextBatch < segments.length &&
      nextBatch < position + 8
    ) {
      const index = nextBatch;
      nextBatch += 4;
      inFlight++;
      prepare(index)
        .then(() => {
          inFlight--;
          fill();
        })
        .catch(error => {
          if (session !== current) return;
          finish(
            denied(error)
              ? ''
              : 'Không tải được âm thanh. Nhấn nghe để thử lại.',
          );
        });
    }
  }

  play.textContent = 'Dừng';
  status.textContent = 'Đang chuẩn bị giọng…';
  try {
    const resumed = context.resume();
    if (context.state === 'suspended') {
      play.textContent = 'Nhấn để nghe';
      current.toggle = () => context.resume();
    }
    await resumed;
    signal.throwIfAborted();
    current.toggle = toggle;
    play.textContent = 'Dừng';
    fill();
  } catch {
    finish('Nhấn nghe để phát');
  }
}
function readingTools() {
  const smaller = $('#smaller'),
    larger = $('#larger'),
    night = $('#night');
  let size =
    Number(readPreference('reader-size')) || (innerWidth < 790 ? 19 : 21);
  let dark = readPreference('reader-dark') === '1';
  function apply() {
    size = Math.max(16, Math.min(30, Math.round(size)));
    $('#text').style.fontSize = size + 'px';
    smaller.disabled = size === 16;
    larger.disabled = size === 30;
    document.documentElement.classList.toggle('night', dark);
    night.setAttribute('aria-pressed', String(dark));
    night.textContent = dark ? 'Sáng' : 'Tối';
  }
  function adjust(step) {
    size += step;
    apply();
    remember('reader-size', String(size));
  }
  smaller.onclick = () => adjust(-1);
  larger.onclick = () => adjust(1);
  night.onclick = () => {
    dark = !dark;
    apply();
    remember('reader-dark', dark ? '1' : '0');
  };
  apply();
}
async function read(book, offset, auto) {
  const group = Math.floor(offset / 100) + 1;
  const {
    data: {chapter, book: info},
  } = await api('/reader/books/' + book + '/chapters/' + offset);
  saveEntry(book, {offset, book: info, time: Date.now()});
  document.title = title(chapter) + ' · ' + info.title;
  const nav = `<div class="pages">${
    offset
      ? `<a rel="prev" aria-keyshortcuts="ArrowLeft" href="#read/${book}/${
          offset - 1
        }">← Trước</a>`
      : ''
  }<a href="#book/${book}/${group}">Mục lục</a>${
    offset + 1 < info.chapter_count
      ? `<a rel="next" aria-keyshortcuts="ArrowRight" href="#read/${book}/${
          offset + 1
        }">Sau →</a>`
      : ''
  }</div>`;
  main.innerHTML = `<article><a href="#book/${book}">${esc(info.title)}</a>
  <div class="reading-tools" role="group" aria-label="Tùy chỉnh đọc">
    <button id="smaller" aria-label="Giảm cỡ chữ">A−</button><button id="larger" aria-label="Tăng cỡ chữ">A+</button>
    <button id="night" aria-label="Chế độ tối">Tối</button>
  </div><h1>${esc(
    title(chapter),
  )}</h1>${nav}<div id="text"></div>${nav}</article>
 <div class="player"><button id="play" disabled>Đang tải…</button><select id="voice" aria-label="Giọng đọc" hidden></select><select id="speed" aria-label="Tốc độ">${speeds
   .map(
     v =>
       `<option value="${v}" ${v === 1 ? 'selected' : ''}>${v.toFixed(
         1,
       )}×</option>`,
   )
   .join(
     '',
   )}</select><span id="status" role="status"></span><input id="seek" type="range" aria-label="Chọn đoạn" min="0" value="0"></div>`;
  readingTools();
  const chunks = speechSegments(chapter.content);
  const parts = chunks.map(() => []);
  const fragment = document.createDocumentFragment();
  const segments = chunks.map(chunk => chunk.text);
  // Keep the printed paragraphs even if one spoken clip spans several lines.
  let cursor = 0;
  let index = 0;
  for (const line of chapter.content.split(/\n+/)) {
    const text = line.trim().replace(/\s+/g, ' ');
    if (!text) continue;
    const p = document.createElement('p');
    const end = cursor + text.length;
    let from = cursor;
    while (from < end) {
      while (chunks[index + 1]?.start <= from) index++;
      const to = Math.min(end, chunks[index + 1]?.start ?? end);
      const part = document.createElement('span');
      if (!parts[index].length) part.id = 'seg' + index;
      parts[index].push(part);
      part.textContent = text.slice(from - cursor, to - cursor);
      p.append(part);
      from = to;
    }
    fragment.append(p);
    cursor = end + 1;
  }
  $('#text').replaceChildren(fragment);
  const seek = $('#seek'),
    play = $('#play'),
    voice = $('#voice');
  const speed = $('#speed');
  const stored = Math.round(Number(readPreference('speed')) * 10) / 10;
  speed.value = String(speeds.includes(stored) ? stored : 1);
  speed.addEventListener('change', () => remember('speed', speed.value));
  seek.max = segments.length - 1;
  const nextChapter =
    offset + 1 < info.chapter_count
      ? 'read/' + book + '/' + (offset + 1)
      : null;
  const begin = () => {
    listeningBook = book;
    return listen(chapter, segments, Number(seek.value), nextChapter, parts);
  };
  const reset = () => {
    stop();
    play.textContent = 'Nghe truyện';
    clearHighlight();
    $('#status').textContent = 'Đoạn ' + (Number(seek.value) + 1);
  };
  seek.onchange = () => {
    $('#seg' + seek.value).scrollIntoView({block: 'center'});
    if (session && !session.paused) begin();
    else reset();
  };
  voice.onchange = () => {
    remember('voice', voice.value);
    if (session && !session.paused) begin();
    else reset();
  };
  const routeSignal = page.signal;
  play.onclick = async () => {
    await initialLogin;
    if (routeSignal.aborted) return;
    if (!authenticated) return promptLogin();
    if (session && !session.paused) return session.toggle?.().catch(reset);
    play.disabled = true;
    try {
      if (session) {
        const active = session;
        await api('/tts/access');
        if (session === active) await active.toggle();
        return;
      }
      const voices = (await api('/tts/voices')).data.voices;
      if (!authenticated || routeSignal.aborted) return;
      voice.hidden = false;
      voice.replaceChildren(
        ...voices.map(
          v =>
            new Option(v.name, v.id, false, v.id === readPreference('voice')),
        ),
      );
      void begin();
    } catch (error) {
      if (error.name === 'AbortError') return;
      reset();
      if (!denied(error))
        $('#status').textContent = 'Giọng chưa sẵn sàng. Hãy thử lại.';
    } finally {
      play.disabled = false;
    }
  };
  play.disabled = !segments.length;
  play.textContent = segments.length ? 'Nghe truyện' : 'Chương trống';
  seek.disabled = !segments.length;
  if (auto) play.click();
}
async function render() {
  loginDialog.close();
  $('#message').close();
  document.documentElement.classList.remove('night');
  const [path, params] = location.hash.slice(1).split('?');
  const [route, book, n, mode] = path.split('/');
  const continuing =
    listeningBook === book &&
    !!book &&
    !session?.paused &&
    (route === 'read' || route === 'book');
  stop(continuing);
  page?.abort();
  page = new AbortController();
  const current = page;
  document.title = 'Đọc Truyện';
  $('input').value = '';
  document
    .querySelectorAll('header a')
    .forEach(a =>
      a.classList.toggle('selected', a.hash === '#' + (route || 'home')),
    );
  main.innerHTML = '<p>Đang tải…</p>';
  window.scrollTo(0, 0);
  try {
    if (route === 'book' || route === 'read') {
      const position = Number(n || 0);
      if (
        !validBookId(book) ||
        !validOffset(position) ||
        (n && !/^\d+$/.test(n))
      )
        throw Error('Đường dẫn không hợp lệ.');
      if (route === 'book') await detail(book, position);
      else await read(book, position, continuing || mode === 'listen');
    } else if (route === 'shelf') {
      const entries = Object.values(library);
      main.innerHTML =
        '<h2>Tủ sách</h2>' +
        grid(entries.filter(e => e.saved).map(e => e.book)) +
        '<h2>Đã đọc gần đây</h2>' +
        grid(
          entries
            .filter(e => e.time)
            .sort((a, b) => b.time - a.time)
            .map(e => e.book),
        );
    } else if (['list', 'rank'].includes(route)) await browse(route, params);
    else await home();
  } catch (e) {
    if (!current.signal.aborted) {
      stop();
      if (e.status === 404 && validBookId(book) && route === 'read') {
        main.innerHTML =
          '<p>Chương này không còn trong kho.</p><a class="btn" href="#book/' +
          book +
          '/1">Mở mục lục</a>';
        return;
      }
      main.innerHTML =
        '<p>Không tải được nội dung.</p><button>Thử lại</button>';
      $('main button').onclick = render;
    }
  }
}
$('form').onsubmit = e => {
  e.preventDefault();
  location.hash =
    'list?' + new URLSearchParams({keyword: $('input').value.trim()});
};
document.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  if (
    loginDialog.open ||
    $('#message').open ||
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.target.isContentEditable ||
    event.target.closest('input, textarea, select, [role="slider"]')
  )
    return;

  const direction = event.key === 'ArrowLeft' ? 'prev' : 'next';
  const link = $(`article .pages a[rel="${direction}"]`);
  if (!link) return;
  event.preventDefault();
  link.click();
});
const initialLogin = refreshLogin();
window.onhashchange = render;
render();
