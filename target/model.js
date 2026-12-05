'use strict';
/* Pure aggregation for the target page (no DOM), also loaded by the bot-side test.
   Payload (from BaleBot\bot\target-data.js): amounts in units of 1e6 rial (0.1 million toman), cartons x10.
   co.t [[brand, tr, tq]] official company targets; co.p [[brand, rr, rq, ir, iq]] all requests of today (r) and invoices of the month to date (i);
   ppl [[name, perf [[brand, rr, rq, ir, iq]], tg [[mgr, sup, brand, tr, tq]]]] with mgr / sup = index in mg / sp or -1. */
var HugTarget = (function () {
  function blank() { return { tr: 0, tq: 0, rr: 0, rq: 0, ir: 0, iq: 0, br: {} }; }
  function slot(a, b) { return a.br[b] || (a.br[b] = { tr: 0, tq: 0, rr: 0, rq: 0, ir: 0, iq: 0 }); }
  function addT(a, b, tr, tq) { a.tr += tr; a.tq += tq; var s = slot(a, b); s.tr += tr; s.tq += tq; }
  function addP(a, list) { for (var i = 0; i < list.length; i++) { var x = list[i], s = slot(a, x[0]); a.rr += x[1]; a.rq += x[2]; a.ir += x[3]; a.iq += x[4]; s.rr += x[1]; s.rq += x[2]; s.ir += x[3]; s.iq += x[4]; } }
  function scale(a) {      // back to rial and cartons
    var f = function (o) { return { tr: o.tr * 1e6, tq: o.tq / 10, rr: o.rr * 1e6, rq: o.rq / 10, ir: o.ir * 1e6, iq: o.iq / 10 }; };
    var out = f(a); out.br = {}; for (var b in a.br) out.br[b] = f(a.br[b]); return out;
  }
  function company(P) { var a = blank(); P.co.t.forEach(function (t) { addT(a, t[0], t[1], t[2]); }); addP(a, P.co.p); return scale(a); }
  // group of target entries: test(e) picks the entries; performance = full performance of every person with a picked entry
  function group(P, test) {
    var a = blank(), n = 0;
    P.ppl.forEach(function (p) { var hit = false; p[2].forEach(function (e) { if (test(e)) { hit = true; addT(a, e[2], e[3], e[4]); } }); if (hit) { n++; addP(a, p[1]); } });
    var s = scale(a); s.people = n; return s;
  }
  function person(P, i) { var p = P.ppl[i], a = blank(); p[2].forEach(function (e) { addT(a, e[2], e[3], e[4]); }); addP(a, p[1]); var s = scale(a); s.people = 1; return s; }
  function uniq(arr) { return arr.filter(function (x, i) { return arr.indexOf(x) === i; }); }
  function managers(P) { var ms = []; P.ppl.forEach(function (p) { p[2].forEach(function (e) { ms.push(e[0]); }); }); return uniq(ms); }
  function supervisors(P, m) { var ss = []; P.ppl.forEach(function (p) { p[2].forEach(function (e) { if (e[0] === m) ss.push(e[1]); }); }); return uniq(ss); }
  function members(P, m, s) { var out = []; P.ppl.forEach(function (p, i) { if (p[2].some(function (e) { return e[0] === m && e[1] === s; })) out.push(i); }); return out; }
  // derived figures for one source and one measure ('r' rial, 'q' cartons).
  // 'i' invoices: month to date vs target x elapsed / working days. 'r' requests: TODAY only vs one working day of target
  // (month target / working days; 0 when today is not a working day, tw = false).
  function stat(x, src, unit, wd, tw) {
    var t = x['t' + unit], act = x[src + unit], e = wd[0], w = wd[1];
    if (src === 'r') { var day = w && tw !== false ? t / w : 0; return { t: t, td: day, act: act, pctTd: day > 0 ? act / day : null, pctM: null, gap: day - act, rem: 0, daily: 0 }; }
    var td = w ? t * e / w : 0, rem = t - act, left = w - e;
    return { t: t, td: td, act: act, pctTd: td > 0 ? act / td : null, pctM: t > 0 ? act / t : null, gap: td - act, rem: rem, daily: left > 0 && rem > 0 ? rem / left : 0 };
  }
  return { company: company, group: group, person: person, managers: managers, supervisors: supervisors, members: members, stat: stat };
})();
if (typeof module !== 'undefined') module.exports = HugTarget;
