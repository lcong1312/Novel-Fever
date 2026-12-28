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
const library = JSON.parse(localStorage.books || '{}');
const save = () => (localStorage.books = JSON.stringify(library));
const id = b => b.id.split('-').pop();
const cover = b => `<img src="/api/covers/${id(b)}" alt="" loading="lazy">`;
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
let token = sessionStorage.getItem('voice-session');
$('#signout').hidden = !token;
const authHeaders = () => token ? {Authorization: 'Bearer ' + token} : {};
function clearLogin() {
  token = null;
  sessionStorage.removeItem('voice-session');
  $('#signout').hidden = true;
  $('#voice')?.replaceChildren();
}
$('#signout').onclick = () => {
  stop();
  void api('/auth/logout', {}).catch(() => {});
  clearLogin();
  if ($('#play')) {
    $('#play').textContent = 'Nghe truyện';
    $('#status').textContent = '';
    clearHighlight();
  }
};
$('#cancel-login').onclick = () => loginDialog.close();
loginDialog.onclose = () => loginForm.reset();
function promptLogin() {
  if (loginDialog.open) return;
  $('#login-error').textContent = '';
  loginDialog.showModal();
}
loginForm.onsubmit = async event => {
  event.preventDefault();
  const submit = loginForm.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    const {data} = await api('/auth/login', {
      email: loginForm.elements.email.value,
      password: loginForm.elements.password.value,
      device_name: 'Trình đọc web',
    });
    if (!loginDialog.open) return;
    token = data.token;
    sessionStorage.setItem('voice-session', token);
    $('#signout').hidden = false;
    loginDialog.close();
    if (data.user.isactive !== true) window.alert(activationMessage);
    else $('#play')?.click();
  } catch (error) {
    $('#login-error').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
};
function denied(error) {
  if (error.status === 401) {
    clearLogin();
    promptLogin();
  } else if (error.status === 403) window.alert(activationMessage);
  else return false;
  return true;
}
async function api(path, body, signal = page.signal) {
  const response = await fetch('/api' + path, {
    signal,
    headers: {
      ...(path.startsWith('/tts/') || path === '/auth/logout' ? authHeaders() : {}),
      ...(body ? {'Content-Type': 'application/json'} : {}),
    },
    ...(body
      ? {
          method: 'POST',
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json();
  signal.throwIfAborted();
  if (!result.success) throw Object.assign(Error(result.message), {status: response.status});
  return result;
}
function actions(b) {
  const offset = library[id(b)]?.offset || 0;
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
  const featured = await api('/books/featured');
  main.innerHTML =
    '<section id="hero"></section><div class="columns"><section id="latest"></section><aside></aside></div>';
  if (featured.data.length) hero(featured.data, 0);
  const [fresh, rank] = await Promise.all([
    api(booksPath + '&limit=10'),
    api(booksPath + '&sort=-view_count&limit=7'),
  ]);
  $('#latest').innerHTML = `<div class="heading"><h2>${icon(
    'clock',
  )}Mới cập nhật</h2><a href="#list">Xem tất cả ${icon(
    'arrow',
  )}</a></div>${grid(fresh.data)}`;
  $('aside').innerHTML =
    `<div class="heading"><h2>${icon(
      'rank',
    )}Đọc nhiều</h2><a href="#rank">Xem tất cả ${icon('arrow')}</a></div>` +
    rank.data
      .map(
        (b, i) =>
          `<a class="row" href="#book/${id(b)}"><em>${i + 1}</em>${cover(
            b,
          )}<div><b>${esc(b.title)}</b><span>${author(b)}</span></div></a>`,
      )
      .join('');
}
function paging(p, link) {
  return `<div class="pages">${
    p.prev ? `<a href="${link(p.prev)}">← Trước</a>` : ''
  } Trang ${p.current} / ${p.last} ${
    p.next ? `<a href="${link(p.next)}">Sau →</a>` : ''
  }</div>`;
}
async function browse(route, params) {
  const rank = route === 'rank';
  const genres = await api('/genres');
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
  const result = await api(booksPath + '&' + query);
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
const title = c => c.name || 'Chương ' + c.index;
async function detail(book, requestedGroup) {
  const offset = library[book]?.offset;
  const n = requestedGroup || Math.floor((offset ?? 0) / 100) + 1;
  const [info, list] = await Promise.all([
    api('/books/' + book),
    chapters(book, n),
  ]);
  const b = info.data;
  document.title = b.title + ' · Đọc Truyện';
  main.innerHTML = `<section class="detail">${cover(b)}<div><h1>${esc(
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
    library[book] = {...library[book], book: b, saved: !library[book]?.saved};
    save();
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

async function listen(chapter, segments, start, nextChapter) {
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
      if (!signal.aborted && denied(error)) finish('');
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
    const part = $('#seg' + position);
    document
      .querySelectorAll('[data-segment="' + position + '"]')
      .forEach(el => el.classList.add('speaking'));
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
    while (job.status !== 'ready') {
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
      const response = await fetch('/api' + job.audio_url, {signal, headers: authHeaders(), cache: 'no-store'});
      if (!response.ok) throw Object.assign(Error('Lỗi tải âm thanh'), {status: response.status});
      const buffer = await context.decodeAudioData(
        await response.arrayBuffer(),
      );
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
        if (waiting && navigator.onLine && ++failures >= 4) throw error;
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
          finish(denied(error) ? '' : 'Không tải được âm thanh. Nhấn nghe để thử lại.');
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
async function read(book, offset, auto) {
  const group = Math.floor(offset / 100) + 1;
  const [list, info] = await Promise.all([
    chapters(book, group),
    api('/books/' + book),
  ]);
  const chapter = (await api('/chapters/' + list.data[offset % 100].id)).data;
  library[book] = {...library[book], offset, book: info.data, time: Date.now()};
  save();
  document.title = title(chapter) + ' · ' + info.data.title;
  const nav = `<div class="pages">${
    offset ? `<a rel="prev" aria-keyshortcuts="ArrowLeft" href="#read/${book}/${offset - 1}">← Trước</a>` : ''
  }<a href="#book/${book}/${group}">Mục lục</a>${
    offset + 1 < list.pagination.total
      ? `<a rel="next" aria-keyshortcuts="ArrowRight" href="#read/${book}/${offset + 1}">Sau →</a>`
      : ''
  }</div>`;
  main.innerHTML = `<article><a href="#book/${book}">${esc(
    info.data.title,
  )}</a><h1>${esc(
    title(chapter),
  )}</h1>${nav}<div id="text"></div>${nav}</article>
 <div class="player"><button id="play" disabled>Đang tải…</button><select id="voice" aria-label="Giọng đọc"></select><select id="speed" aria-label="Tốc độ">${speeds
   .map(v => `<option value="${v}" ${v === 1 ? 'selected' : ''}>${v.toFixed(1)}×</option>`)
   .join(
     '',
   )}</select><span id="status"></span><input id="seek" type="range" aria-label="Chọn đoạn" min="0" value="0"></div>`;
  const chunks = speechSegments(chapter.content);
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
      part.dataset.segment = index;
      if (from === chunks[index].start) part.id = 'seg' + index;
      part.textContent = text.slice(from - cursor, to - cursor);
      p.append(part);
      from = to;
    }
    $('#text').append(p);
    cursor = end + 1;
  }
  const seek = $('#seek'),
    play = $('#play'),
    voice = $('#voice');
  const speed = $('#speed');
  const stored = Math.round(Number(localStorage.speed) * 10) / 10;
  speed.value = String(speeds.includes(stored) ? stored : 1);
  speed.addEventListener('change', () => (localStorage.speed = speed.value));
  seek.max = segments.length - 1;
  const nextChapter =
    offset + 1 < list.pagination.total
      ? 'read/' + book + '/' + (offset + 1)
      : null;
  const begin = () => {
    listeningBook = book;
    return listen(chapter, segments, Number(seek.value), nextChapter);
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
    localStorage.voice = voice.value;
    if (session && !session.paused) begin();
    else reset();
  };
  play.onclick = async () => {
    if (!token) return promptLogin();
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
      if (!token) return;
      voice.replaceChildren(...voices.map(
        v => new Option(v.name, v.id, false, v.id === localStorage.voice),
      ));
      void begin();
    } catch (error) {
      if (error.name === 'AbortError') return;
      reset();
      if (!denied(error)) $('#status').textContent = 'Giọng chưa sẵn sàng. Hãy thử lại.';
    } finally {
      play.disabled = false;
    }
  };
  play.disabled = false;
  play.textContent = 'Nghe truyện';
  if (auto) play.click();
}
async function render() {
  loginDialog.close();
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
    if (route === 'book') await detail(book, Number(n));
    else if (route === 'read')
      await read(book, Number(n) || 0, continuing || mode === 'listen');
    else if (route === 'shelf') {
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
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.target.isContentEditable ||
    event.target.closest('input, textarea, select, [role="slider"]')
  ) return;

  const direction = event.key === 'ArrowLeft' ? 'prev' : 'next';
  const link = $(`article .pages a[rel="${direction}"]`);
  if (!link) return;
  event.preventDefault();
  link.click();
});
window.onhashchange = render;
render();
