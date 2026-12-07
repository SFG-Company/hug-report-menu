'use strict';
/* HUG target mini app (Bale). Static page, no data of its own: the HUG Eye bot puts the month's targets and the
   request / invoice performance into the button URL (?hm=e1.<encrypted>), see BaleBot\bot\target-data.js.
   Same crypto as the report builder (../app.js): PBKDF2-SHA256 from the viewer's Bale user id, AES-CBC + HMAC.
   Views: company -> managers -> supervisors -> visitors (tap to drill, back to return). Display only; the one thing it sends is the refresh request {"a":"tg-refresh"} (no data). */
(function () {
  const $ = id => document.getElementById(id);
  const WA = window.Bale && window.Bale.WebApp ? window.Bale.WebApp : null;
  const FA = s => String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let P = null, unit = 'r', stale = '', dataAt = '';
  const stack = [{ k: 'co' }];

  /* ---------- decrypt (same as ../app.js) ---------- */
  function b64urlBytes(s) { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('nozip');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text());
  }
  async function decrypt(blob) {
    const user = WA && WA.initDataUnsafe && WA.initDataUnsafe.user;
    const uid = user && user.id !== undefined && user.id !== null ? String(user.id) : '';
    if (!/^\d{1,15}$/.test(uid)) throw new Error('nouser');
    if (!window.crypto || !crypto.subtle) throw new Error('nocrypto');
    const all = b64urlBytes(blob);
    if (all.length < 16 + 16 + 16 + 32) throw new Error('badlist');
    const salt = all.slice(0, 16), iv = all.slice(16, 32), ct = all.slice(32, all.length - 32), mac = all.slice(all.length - 32);
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('hug-report-menu:v1:' + uid), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, 512));
    const mk = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', mk, mac, all.slice(0, all.length - 32))) throw new Error('badkey');
    const ek = await crypto.subtle.importKey('raw', bits.slice(0, 32), { name: 'AES-CBC' }, false, ['decrypt']);
    return inflate(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, ek, ct)));
  }

  /* ---------- formatting ---------- */
  const nf = (v, d) => FA(Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })).replace(/,/g, '٬').replace(/\./g, '٫');
  function amt(v, short) {          // rial -> toman text
    if (unit === 'q') return nf(Math.round(v), 0) + (short ? '' : ' کارتن');
    const t = v / 10, a = Math.abs(t);
    if (a >= 1e9) return nf(t / 1e9, a >= 1e11 ? 1 : 2) + ' میلیارد';
    return nf(t / 1e6, a >= 1e8 ? 0 : 1) + ' میلیون';
  }
  const pc = v => v == null || !isFinite(v) ? '—' : nf(Math.round(v * 100), 0) + '٪';
  const tone = p => p == null ? 'na' : p >= 1 ? 'ok' : p >= .8 ? 'warn' : 'bad';
  function gapChip(g) {
    const near = Math.abs(g) < (unit === 'q' ? 0.5 : 5e6);
    if (near) return '<span class="chip ok">هم‌سطح هدف امروز</span>';
    return g > 0 ? `<span class="chip bad">عقب ${amt(g)}</span>` : `<span class="chip ok">جلوتر ${amt(-g)}</span>`;
  }
  function bar(p) { const w = p == null ? 0 : Math.max(2, Math.min(100, p * 100)); return `<div class="bar ${tone(p)}"><span data-w="${w.toFixed(1)}"></span></div>`; }

  /* ---------- views ---------- */
  const H = window.HugTarget;
  function nodeOf(f) {
    if (f.k === 'co') return { x: H.company(P), title: 'تارگت شرکت', kind: 'شرکت' };
    if (f.k === 'm') return { x: H.group(P, e => e[0] === f.m), title: f.m < 0 ? 'بدون مدیر فروش' : P.mg[f.m], kind: 'مدیر فروش' };
    if (f.k === 's') return { x: H.group(P, e => e[0] === f.m && e[1] === f.s), title: f.s < 0 ? 'بدون سرپرست' : P.sp[f.s], kind: 'سرپرست' };
    return { x: H.person(P, f.i), title: P.ppl[f.i][0], kind: 'ویزیتور' };
  }
  function children(f) {
    if (f.k === 'co') return H.managers(P).map(m => ({ k: 'm', m }));
    if (f.k === 'm') return H.supervisors(P, f.m).map(s => ({ k: 's', m: f.m, s }));
    if (f.k === 's') return H.members(P, f.m, f.s).map(i => ({ k: 'v', i }));
    return [];
  }
  const childTitle = { co: 'مدیران فروش', m: 'سرپرست‌ها', s: 'ویزیتورها' };

  const st = (x, src) => H.stat(x, src, unit, P.wd, P.tw);
  function sourceCard(x, src) {
    const s = st(x, src);
    if (src === 'r') return `<section class="src"><div class="sh"><b>📥 درخواست</b><span class="big ${tone(s.pctTd)}">${pc(s.pctTd)}</span></div>
      ${bar(s.pctTd)}
      <div class="kv"><span>امروز</span><b>${amt(s.act)}</b></div>
      <div class="gap">${s.td > 0 ? gapChip(s.gap) : '<span class="chip">امروز روز کاری نیست</span>'}</div>
      <div class="kv"><span>هدف امروز</span><b>${amt(s.td)}</b></div>
      <div class="kv"><span>فقط</span><b>${FA(P.jd)}</b></div></section>`;
    return `<section class="src"><div class="sh"><b>🧾 فاکتور</b><span class="big ${tone(s.pctTd)}">${pc(s.pctTd)}</span></div>
      ${bar(s.pctTd)}
      <div class="kv"><span>تا امروز</span><b>${amt(s.act)}</b></div>
      <div class="gap">${gapChip(s.gap)}</div>
      <div class="kv"><span>از هدف کل ماه</span><b>${pc(s.pctM)}</b></div>
      <div class="kv"><span>${s.rem > 0 ? 'لازم در هر روز' : 'هدف ماه'}</span><b>${s.rem > 0 ? amt(s.daily) : 'محقق شد ✓'}</b></div></section>`;
  }
  function brandTable(x) {
    const names = P.b, rows = Object.keys(x.br).map(b => ({ b: +b, v: x.br[b] })).filter(r => r.v['t' + unit] > 0 || r.v['i' + unit] > 0 || r.v['r' + unit] > 0)
      .sort((a, b) => b.v['t' + unit] - a.v['t' + unit] || b.v['i' + unit] - a.v['i' + unit]);
    if (!rows.length) return '';
    // table cells: bare numbers, the unit is named once under the title (million toman or cartons)
    const n = v => { if (unit === 'q') return nf(Math.round(v), 0); const t = v / 1e7; return nf(t, Math.abs(t) < 10 && t !== 0 ? 1 : 0); };
    const body = rows.map(r => { const si = st(r.v, 'i'), sr = st(r.v, 'r');
      const left = sr.td > 0 ? (sr.gap > 0 ? `<td class="bad">${n(sr.gap)}</td>` : '<td class="ok">✓</td>') : '<td class="na">—</td>';
      return `<tr><th>${esc(names[r.b])}</th><td>${r.v['t' + unit] > 0 ? n(si.td) : '<span class="mute">بدون هدف</span>'}</td><td class="${tone(si.pctTd)}">${si.td > 0 ? pc(si.pctTd) : n(si.act)}</td><td>${sr.td > 0 ? n(sr.td) : '—'}</td><td class="${tone(sr.pctTd)}">${sr.td > 0 ? pc(sr.pctTd) : n(sr.act)}</td>${left}</tr>`; }).join('');
    return `<section class="card"><h2>به تفکیک برند <span class="mute">· ارقام به ${unit === 'q' ? 'کارتن' : 'میلیون تومان'}</span></h2><div class="btw"><table class="bt"><thead><tr><th>برند</th><th>هدف تا امروز</th><th>فاکتور</th><th>هدف امروز</th><th>درخواست امروز</th><th>مانده تا تحقق روزانه</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  }
  function childList(f) {
    const ch = children(f); if (!ch.length) return '';
    const items = ch.map(c => { const n = nodeOf(c), si = st(n.x, 'i'), sr = st(n.x, 'r'); return { c, n, si, sr }; })
      .sort((a, b) => b.si.gap - a.si.gap);
    const html = items.map((it, i) => `<button type="button" class="item" data-i="${i}">
        <div class="ih"><b>${esc(it.n.title)}</b>${it.c.k !== 'v' ? `<span class="mute">${FA(it.n.x.people)} نفر</span>` : ''}<span class="go">‹</span></div>
        <div class="two"><div><small>فاکتور ${pc(it.si.pctTd)}</small>${bar(it.si.pctTd)}</div><div><small>درخواست امروز ${pc(it.sr.pctTd)}</small>${bar(it.sr.pctTd)}</div></div>
        <div class="ig">${it.si.td > 0 ? (it.si.gap > 0 ? `<span class="bad">فاکتور عقب ${amt(it.si.gap)}</span>` : `<span class="ok">فاکتور جلوتر ${amt(-it.si.gap)}</span>`) : '<span class="mute">بدون هدف</span>'}</div>
      </button>`).join('');
    const wrap = document.createElement('div');
    wrap.innerHTML = `<section class="card"><h2>${childTitle[f.k]} <span class="mute">· بیشترین عقب‌ماندگی فاکتور بالاتر</span></h2><div class="list">${html}</div></section>`;
    wrap.querySelectorAll('.item').forEach(b => b.onclick = () => { stack.push(items[+b.dataset.i].c); draw(true); });
    return wrap;
  }
  function draw(scrollTop) {
    const f = stack[stack.length - 1], n = nodeOf(f), x = n.x;
    $('title').textContent = (stack.length === 1 ? '🎯 ' : '') + n.title;
    $('sub').textContent = `${n.kind}${f.k !== 'co' && f.k !== 'v' ? ' · ' + FA(x.people) + ' ویزیتور' : ''} · روز کاری ${FA(P.wd[0])} از ${FA(P.wd[1])}${dataAt ? ' · داده ساعت ' + dataAt : ''}`;
    $('back').hidden = stack.length < 2;
    try { if (WA && WA.BackButton) { stack.length > 1 ? WA.BackButton.show() : WA.BackButton.hide(); } } catch (e) { /* older clients */ }
    $('crumbs').hidden = stack.length < 2;
    $('crumbs').innerHTML = stack.map((s, i) => `<button type="button" data-d="${i}" ${i === stack.length - 1 ? 'class="cur"' : ''}>${esc(s.k === 'co' ? 'شرکت' : nodeOf(s).title)}</button>`).join('<span>‹</span>');
    $('crumbs').querySelectorAll('button').forEach(b => b.onclick = () => { stack.length = +b.dataset.d + 1; draw(true); });
    const tm = x['t' + unit], td = P.wd[1] ? tm * P.wd[0] / P.wd[1] : 0, dayT = st(x, 'r').td;
    const main = $('main'); main.textContent = '';
    const top = document.createElement('div');
    top.innerHTML = `${stale ? '<p class="warn-box">⚠️ ' + esc(stale) + '</p>' : ''}${P.prov ? '<p class="warn-box">⚠️ هدف‌های این ماه علی‌الحساب‌اند (اهداف ماه قبل جایگزین شده‌اند).</p>' : ''}
      <section class="card hero"><div class="tg"><div class="full"><small>هدف کل ماه</small><b>${amt(tm)}</b></div><div><small>هدف تا امروز</small><b>${amt(td)}</b></div><div><small>هدف امروز</small><b>${dayT > 0 ? amt(dayT) : 'روز کاری نیست'}</b></div></div>
      ${tm > 0 ? `<div class="srcs">${sourceCard(x, 'i')}${sourceCard(x, 'r')}</div>` : '<p class="mute">برای این بخش هدفی ثبت نشده است.</p>'}</section>
      ${brandTable(x)}`;
    main.appendChild(top);
    const cl = childList(f); if (cl) main.appendChild(cl);
    if (f.k === 'co') {
      const sumT = H.group(P, () => true)['t' + unit], note = document.createElement('p'); note.className = 'note';
      note.textContent = `هدف شرکت = هدف رسمی برندها (همان داشبورد مدیرعامل) ؛ فاکتور = از اول ماه تا امروز در برابر هدف تا امروز؛ درخواست = فقط درخواست‌های امروز در برابر هدف یک روز کاری (هدف ماه ÷ روزهای کاری). جمع هدف افراد ${amt(sumT)} است${P.un && P.un[0] ? ' و هدف‌های بدون ویزیتور در افراد منظور نشده' : ''}.`;
      main.appendChild(note);
    }
    main.querySelectorAll('[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; });     // CSSOM is allowed by the CSP, style attributes are not
    if (scrollTop) window.scrollTo(0, 0);
  }
  function back() { if (stack.length > 1) { stack.pop(); draw(true); } }
  $('back').onclick = back;
  try { if (WA && WA.BackButton && WA.BackButton.onClick) WA.BackButton.onClick(back); } catch (e) { /* older clients */ }
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { unit = b.dataset.u; document.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); if (P) draw(false); });
  // «🔄 به‌روزرسانی»: the page holds no data source of its own. Since 2026-12-07 every tap on «تارگت» in the bot builds
  // a fresh page, so the way to refresh is to close this one and tap «تارگت» again. First it tries
  // Bale.WebApp.sendData('{"a":"tg-refresh"}'), which reaches the bot only from an older menu whose keyboard button opened
  // the page (Bale then closes it and the bot answers with a fresh button). Otherwise the page says so and closes itself.
  $('refresh').onclick = () => {
    const say = t => { $('rmsg').textContent = t; $('rmsg').hidden = false; };
    const how = 'برای عدد تازه، این صفحه را ببندید و «تارگت» را دوباره در ربات بزنید؛ هر بار دادهٔ همان لحظه ساخته می‌شود.';
    if (!(WA && WA.initData && typeof WA.sendData === 'function')) { say(how); return; }
    $('refresh').disabled = true;
    let err = false;
    try { WA.sendData('{"a":"tg-refresh"}'); } catch (e) { err = true; }
    setTimeout(() => {
      say('صفحه بسته می‌شود؛ «تارگت» را دوباره در ربات بزنید تا عدد همین لحظه بیاید.');
      setTimeout(() => { try { WA.close(); } catch (e) { $('refresh').disabled = false; say(how); } }, 2500);
    }, err ? 0 : 1500);
  };

  function showMsg(t) { $('msg').textContent = t; $('msg').hidden = !t; }
  (async () => {
    try { if (WA && WA.ready) WA.ready(); if (WA && WA.expand) WA.expand(); } catch (e) { /* older clients */ }
    const q = new URLSearchParams(location.search).get('hm') || '';
    try {
      if (!q.startsWith('e1.')) throw new Error('nolist');
      P = await decrypt(q.slice(3));
      if (!P || P.v !== 3 || !P.co || !Array.isArray(P.ppl)) throw new Error('badlist');
      // HUG Yar: a personal slice starts at (and never goes above) the viewer's own node
      if (P.sc) { const r = P.sc.r; if (!P.ppl.length || ['m', 's', 'v'].indexOf(r) < 0) throw new Error('badlist'); stack.length = 0; stack.push(r === 'm' ? { k: 'm', m: 0 } : r === 's' ? { k: 's', m: 0, s: 0 } : { k: 'v', i: 0 }); }
      // a menu button keeps the data of the moment the menu was sent: say so when that day is over
      try {
        const pt = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
        const g = t => (pt.find(x => x.type === t) || {}).value || '', today = g('year').replace(/[^0-9]/g, '') + '/' + g('month') + '/' + g('day');
        if (/^[0-9]{4}[/][0-9]{2}[/][0-9]{2}$/.test(today) && P.jd && today !== P.jd) stale = 'این اعداد مربوط به ' + FA(P.jd) + ' است، نه امروز. برای عدد امروز «تارگت» را دوباره در ربات بزنید.';
      } catch (e) { /* no Persian calendar in this client: no warning */ }
      const at = new Date(P.at), hh = isNaN(at) ? '' : FA(String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0'));
      dataAt = hh;
      // same day but an old button (2026-12-06: the owner reopened a 07:42 button at 11:27 and saw 0 requests): say how old it is
      const age = isNaN(at) ? 0 : Math.floor((Date.now() - at.getTime()) / 60000);
      if (!stale && age > 30) {
        const ago = age < 60 ? FA(age) + ' دقیقه' : FA(Math.floor(age / 60)) + ' ساعت' + (age % 60 ? ' و ' + FA(age % 60) + ' دقیقه' : '');
        stale = `این اعداد مال ساعت ${hh} است (${ago} پیش) و درخواست‌ها و فاکتورهای بعد از آن را ندارد. برای عدد تازه، این صفحه را ببندید و «تارگت» را دوباره در ربات بزنید.`;
      }
      $('foot').textContent = `ماه میلادی ${FA(P.month)} (${FA(P.j0)} تا ${FA(P.jd)}) · داده ساعت ${hh} · برای عدد تازه، «تارگت» را دوباره در ربات بزنید`;
      draw(false);
    } catch (e) {
      const why = { nozip: 'این نسخهٔ بله دادهٔ فشرده را باز نمی‌کند.', nocrypto: 'این نسخهٔ بله رمزگشایی را پشتیبانی نمی‌کند.', nouser: 'بله شناسهٔ حساب شما را به صفحه نداد.',
        badkey: 'این دکمه برای حساب دیگری ساخته شده است.' }[e.message] || 'دادهٔ تارگت نرسید.';
      showMsg(`${why} «تارگت» را دوباره در ربات بزنید تا دکمهٔ تازه بیاید. (کد: ${e.message})`);
    }
  })();
})();
