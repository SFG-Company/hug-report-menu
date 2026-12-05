'use strict';
/* HUG report builder mini app (Bale). Static page, no data of its own:
   - option lists (active visitors, recent Jalali days) arrive from the bot in the URL fragment  #hm=z<base64url deflate-raw JSON>
     (a fragment is never sent to the page host);
   - the user's choice goes back to the bot with Bale.WebApp.sendData(JSON) and the bot builds and sends the report.
   The bot re-validates everything; this page only helps to pick a valid request. */
(function () {
  const $ = id => document.getElementById(id);
  const WA = window.Bale && window.Bale.WebApp ? window.Bale.WebApp : null;
  const REPORTS = [
    { id: 'visits', t: 'ویزیت‌ها و درخواست', live: true, filters: ['period', 'visitor'] },
    { id: 'target', t: 'تارگت', live: false, filters: [] },
    { id: 'ceo', t: 'داشبورد مدیرعامل', live: false, filters: [] },
    { id: 'dues', t: 'مطالبات', live: false, filters: [] },
    { id: 'resources', t: 'منابع و مصارف', live: false, filters: [] }
  ];
  const PERIODS = [['today', 'امروز'], ['yday', 'دیروز'], ['7d', '۷ روز اخیر'], ['30d', '۳۰ روز اخیر'], ['month', 'ماه جاری'], ['pmonth', 'ماه قبل'], ['custom', 'بازهٔ دلخواه']];
  const FA = s => String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const norm = s => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[‌\s]+/g, ' ').trim();
  const st = { r: 'visits', p: 'today', f: '', t: '', vis: 'all', visName: 'همه ویزیتورها' };
  let opt = { vs: [], ds: [] };

  function b64urlBytes(s) {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
  }
  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('nozip');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text());
  }
  // v2 (2026-12-05): Bale replaces the URL fragment with its own launch data, so the bot sends the list in the query
  // (?hm=e1....), encrypted with a key derived from the viewer's Bale user id. Bale hands that id only to this page
  // (initDataUnsafe.user.id, from its fragment), so the page host never sees the key. Mirrors BaleBot\bot\miniapp.ps1.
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
  async function readOptions() {
    const q = new URLSearchParams(location.search).get('hm') || '';
    if (q.startsWith('e1.')) return decrypt(q.slice(3));
    const h = (window.__hugHash && window.__hugHash.indexOf('hm=') >= 0) ? window.__hugHash : location.hash;   // v1 links
    const raw = h.replace(/^#/, '').split('&').map(x => x.split('=')).find(x => x[0] === 'hm');
    if (!raw || !raw[1]) throw new Error('nolist');
    const v = decodeURIComponent(raw[1]);
    if (v[0] === 'z') return inflate(b64urlBytes(v.slice(1)));
    throw new Error('badlist');
  }
  // Names only (never values) of what reached the page, so a failure report says which part of the URL was lost.
  function diag() {
    const keys = s => s.replace(/^[#?]/, '').split('&').map(x => x.split('=')[0]).filter(Boolean).join(',') || '-';
    return `q:${keys(location.search)} h:${keys(window.__hugHash || '')} u:${WA && WA.initDataUnsafe && WA.initDataUnsafe.user ? 1 : 0}`;
  }

  function chip(label, on, disabled, onClick, small) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (on ? ' on' : ''); b.disabled = !!disabled;
    b.textContent = label; if (small) { const s = document.createElement('small'); s.textContent = small; b.appendChild(s); }
    b.onclick = onClick; return b;
  }
  function drawReports() {
    const box = $('reports'); box.textContent = '';
    for (const r of REPORTS) box.appendChild(chip(r.t, st.r === r.id, !r.live, () => { st.r = r.id; draw(); }, r.live ? '' : '(به‌زودی)'));
  }
  function drawPeriods() {
    const box = $('periods'); box.textContent = '';
    for (const [id, t] of PERIODS) box.appendChild(chip(t, st.p === id, false, () => { st.p = id; draw(); }));
    $('custom').hidden = st.p !== 'custom';
  }
  function fillDays() {
    for (const id of ['from', 'to']) {
      const sel = $(id); sel.textContent = '';
      const ph = document.createElement('option'); ph.value = ''; ph.textContent = 'انتخاب روز'; sel.appendChild(ph);
      for (const d of opt.ds || []) { const o = document.createElement('option'); o.value = d; o.textContent = FA(d); sel.appendChild(o); }
      sel.onchange = () => { st[id === 'from' ? 'f' : 't'] = sel.value; drawSummary(); };
    }
  }
  function drawVisitors() {
    const q = norm($('vsearch').value), box = $('vlist'); box.textContent = '';
    const all = [['all', 'همه ویزیتورها'], ...(opt.vs || [])];
    const shown = all.filter(([c, n]) => c === 'all' || !q || norm(n).includes(q));
    for (const [code, name] of shown) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'item' + (st.vis === code ? ' on' : '');
      b.textContent = name; b.onclick = () => { st.vis = code; st.visName = name; drawVisitors(); drawSummary(); };
      box.appendChild(b);
    }
    if (shown.length === 1 && q) { const p = document.createElement('div'); p.className = 'item mute'; p.textContent = 'ویزیتوری با این نام پیدا نشد'; box.appendChild(p); }
  }
  function drawSummary() {
    const r = REPORTS.find(x => x.id === st.r), p = PERIODS.find(x => x[0] === st.p)[1];
    const range = st.p === 'custom' ? `از ${st.f ? FA(st.f) : '…'} تا ${st.t ? FA(st.t) : '…'}` : p;
    $('summary').textContent = `${r.t} · ${range} · ${st.visName} · متن`;
    $('go').disabled = !r.live || (st.p === 'custom' && (!st.f || !st.t));
  }
  function draw() {
    const r = REPORTS.find(x => x.id === st.r);
    drawReports(); drawPeriods();
    $('sec-period').hidden = !r.filters.includes('period');
    $('sec-visitor').hidden = !r.filters.includes('visitor');
    $('sec-soon').hidden = r.live; $('sec-soon').textContent = r.live ? '' : 'این گزارش به‌زودی به گزارش‌ساز اضافه می‌شود.';
    drawSummary();
  }
  function showMsg(t) { $('msg').textContent = t; $('msg').hidden = !t; }

  $('go').onclick = () => {
    const req = { v: 1, r: st.r, p: st.p, f: st.p === 'custom' ? st.f : '', t: st.p === 'custom' ? st.t : '', vis: st.vis, o: 'text' };
    if (st.p === 'custom' && st.f && st.t && st.f > st.t) { req.f = st.t; req.t = st.f; }
    const data = JSON.stringify(req);
    // Inside Bale, initData (signed by Bale) is present; the SDK script also loads in a normal browser, where it is empty.
    if (WA && WA.initData && typeof WA.sendData === 'function') {
      // Bale closes the mini app after sendData. Some clients (seen on a tablet, 2026-12-05) have no bridge for it:
      // the call throws or is silently dropped. If the page is still open after 3 s, offer the request as text the
      // user can paste into the bot chat (the bot accepts the same JSON as a plain message, with the same checks).
      let err = '';
      try { WA.sendData(data); } catch (e) { err = String(e && e.message || e); }
      setTimeout(() => showFallback(data, err), err ? 0 : 3000);
      return;
    }
    $('preview').hidden = false; $('preview').textContent = 'Preview outside Bale - would send:\n' + data;
  };
  function showFallback(data, err) {
    const p = (WA && WA.initParams && WA.initParams.tgWebAppPlatform) || '-';
    $('fb').hidden = false; $('fbtext').value = data;
    $('fbdiag').textContent = `platform:${p} · v:${(WA && WA.version) || '-'} · bridge:${typeof window.BaleWebApp === 'object' ? 1 : 0} · iframe:${window.parent !== window ? 1 : 0}${err ? ' · ' + err.slice(0, 60) : ''}`;
    $('fb').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $('fbcopy').onclick = async () => {
    const t = $('fbtext'); let ok = false;
    try { await navigator.clipboard.writeText(t.value); ok = true; } catch (e) { /* webviews may block the clipboard API */ }
    if (!ok) { t.focus(); t.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } }
    $('fbcopy').textContent = ok ? 'کپی شد ✓' : 'متن را انتخاب و کپی کنید';
  };
  $('vsearch').oninput = drawVisitors;

  (async () => {
    try { if (WA && WA.ready) WA.ready(); if (WA && WA.expand) WA.expand(); } catch (e) { /* older clients */ }
    try {
      opt = await readOptions();
      $('fresh').textContent = `فهرست به‌روز از سیستم: ${FA(opt.today || '')} · ${FA((opt.vs || []).length)} ویزیتور فعال`;
    } catch (e) {
      console.error('options', e);
      const why = {
        nozip: 'این نسخهٔ بله فهرست فشرده را باز نمی‌کند.',
        nocrypto: 'این نسخهٔ بله رمزگشایی فهرست را پشتیبانی نمی‌کند.',
        nouser: 'بله شناسهٔ حساب شما را به صفحه نداد؛ فهرست رمزدار باز نشد.',
        badkey: 'فهرست برای حساب دیگری ساخته شده است؛ «منو» را دوباره بفرستید و از دکمهٔ تازه باز کنید.'
      }[e.message] || 'فهرست ویزیتورها نرسید؛ «منو» را دوباره بفرستید و گزارش‌ساز را از دکمهٔ تازه باز کنید.';
      showMsg(`${why} فعلاً فقط «همه ویزیتورها» در دسترس است. (کد: ${e.message} · ${diag()})`);
    }
    fillDays(); drawVisitors(); draw();
  })();
})();
