/* All the rules of the equipment board. Pure functions over one state object; no DOM here. */
(function (g) {
  'use strict';

  var KEY = 'tsiyud-v1';
  var UNITS = ["יח'", 'מטר', 'מ"ר', 'גליל', 'בקבוק', 'חבילה'];

  function round(n) { return Math.round(n * 100) / 100; }

  function parseQty(v) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).trim().replace(',', '.'));
    return isFinite(n) && n > 0 ? round(n) : 0;
  }

  function str(v) { return v == null ? '' : String(v).trim(); }

  var seq = 0;
  function uid() { seq += 1; return Date.now().toString(36) + seq.toString(36) + Math.random().toString(36).slice(2, 6); }

  function today() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return undefined;
  }
  function getItem(state, id) { return byId(state.items, id); }
  function getOuting(state, id) { return byId(state.outings, id); }

  /* ---------- catalogue ---------- */

  function addItem(state, data) {
    var name = str(data.name);
    var cat = str(data.cat) || 'שונות';
    if (!name) return null;
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].name === name && state.items[i].cat === cat) return null;
    }
    if (state.cats.indexOf(cat) < 0) state.cats.push(cat);
    var it = {
      id: uid(), name: name, cat: cat, unit: str(data.unit) || UNITS[0],
      have: parseQty(data.have), counted: data.have != null && data.have !== '',
      consumable: !!data.consumable, note: str(data.note)
    };
    state.items.push(it);
    return it;
  }

  function updateItem(state, id, patch) {
    var it = getItem(state, id);
    if (!it) return;
    if ('name' in patch && str(patch.name)) it.name = str(patch.name);
    if ('cat' in patch && str(patch.cat)) {
      it.cat = str(patch.cat);
      if (state.cats.indexOf(it.cat) < 0) state.cats.push(it.cat);
    }
    if ('unit' in patch && str(patch.unit)) it.unit = str(patch.unit);
    if ('have' in patch) { it.have = parseQty(patch.have); it.counted = true; }
    if ('consumable' in patch) it.consumable = !!patch.consumable;
    if ('note' in patch) it.note = str(patch.note);
  }

  function setHave(state, id, n) { updateItem(state, id, { have: n }); }

  /* What he counts on the shelf does not include what is out with a group. */
  function setShelf(state, id, n) { setHave(state, id, round(parseQty(n) + outQty(state, id))); }

  function deleteItem(state, id) {
    if (outQty(state, id) > 0 || owedQty(state, id) > 0) return false;
    state.items = state.items.filter(function (i) { return i.id !== id; });
    return true;
  }

  /* ---------- where things are ---------- */

  function outQty(state, itemId) {
    var sum = 0;
    state.outings.forEach(function (o) {
      if (o.closed) return;
      o.lines.forEach(function (l) {
        if (l.itemId === itemId && !l.consumable) sum += l.qty - l.back;
      });
    });
    return round(sum);
  }

  function owedQty(state, itemId) {
    var sum = 0;
    state.debts.forEach(function (d) { if (d.itemId === itemId) sum += d.qty - d.paid; });
    return round(sum);
  }

  function available(state, itemId) {
    var it = getItem(state, itemId);
    return it ? round(it.have - outQty(state, itemId)) : 0;
  }

  /* ---------- taking ---------- */

  function createOuting(state, data) {
    var who = str(data.who);
    if (!who) return { error: 'who' };

    var merged = Object.create(null);
    var order = [];
    (data.lines || []).forEach(function (l) {
      var q = parseQty(l.qty);
      if (!q || !getItem(state, l.itemId)) return;
      if (!(l.itemId in merged)) { merged[l.itemId] = 0; order.push(l.itemId); }
      merged[l.itemId] = round(merged[l.itemId] + q);
    });
    if (!order.length) return { error: 'lines' };

    if (!data.force) {
      var over = order.filter(function (id) {
        return getItem(state, id).counted && merged[id] > available(state, id);
      }).map(function (id) { return getItem(state, id).name; });
      if (over.length) return { error: 'over', items: over };
    }

    var lines = order.map(function (id) {
      var it = getItem(state, id);
      var q = merged[id];
      /* cut = what this take really removed from stock, so a cancel can put back exactly that.
         An item nobody counted yet has no trustworthy number, so its stock is left alone. */
      var cut = it.consumable && it.counted ? Math.min(q, it.have) : 0;
      it.have = round(it.have - cut);
      return { itemId: id, name: it.name, unit: it.unit, qty: q, back: it.consumable ? q : 0, consumable: it.consumable, cut: cut };
    });

    var outing = {
      id: uid(), who: who, title: str(data.title), date: str(data.date) || today(), note: str(data.note),
      /* 'small' = the weekly activities, 'big' = the monthly trips and events */
      kind: data.kind === 'big' ? 'big' : 'small',
      closed: lines.every(function (l) { return l.consumable; }), lines: lines
    };
    state.outings.push(outing);
    return { outing: outing };
  }

  /* Open outings can be cancelled; so can one that closed itself because it held only consumables. */
  function canCancel(state, outingId) {
    var o = getOuting(state, outingId);
    return !!o && (!o.closed || o.lines.every(function (l) { return l.consumable; }));
  }

  function cancelOuting(state, outingId) {
    var o = getOuting(state, outingId);
    if (!canCancel(state, outingId)) return false;
    o.lines.forEach(function (l) {
      var it = getItem(state, l.itemId);
      if (it && l.cut) it.have = round(it.have + l.cut);
    });
    state.outings = state.outings.filter(function (x) { return x.id !== outingId; });
    return true;
  }

  /* ---------- returning ---------- */

  function setBack(state, outingId, itemId, n) {
    var o = getOuting(state, outingId);
    if (!o || o.closed) return;
    o.lines.forEach(function (l) {
      if (l.itemId === itemId && !l.consumable) l.back = Math.min(l.qty, parseQty(n));
    });
  }

  function allBack(state, outingId) {
    var o = getOuting(state, outingId);
    if (!o || o.closed) return;
    o.lines.forEach(function (l) { l.back = l.qty; });
  }

  function missingLines(outing) {
    return outing.lines.filter(function (l) { return !l.consumable && l.back < l.qty; });
  }

  function closeOuting(state, outingId, notes) {
    var o = getOuting(state, outingId);
    if (!o || o.closed) return [];
    var made = missingLines(o).map(function (l) {
      var miss = round(l.qty - l.back);
      var it = getItem(state, l.itemId);
      if (it && it.counted) it.have = Math.max(0, round(it.have - miss));
      var d = {
        id: uid(), outingId: o.id, who: o.who, title: o.title, date: o.date,
        itemId: l.itemId, name: l.name, unit: l.unit, qty: miss, paid: 0,
        note: str(notes && notes[l.itemId])
      };
      state.debts.push(d);
      return d;
    });
    o.closed = true;
    return made;
  }

  /* ---------- debts ---------- */

  function payDebt(state, debtId, n) {
    var d = byId(state.debts, debtId);
    if (!d) return 0;
    var amount = Math.min(n === Infinity ? Infinity : parseQty(n), round(d.qty - d.paid));
    if (amount <= 0) return 0;
    d.paid = round(d.paid + amount);
    var it = getItem(state, d.itemId);
    if (it && it.counted) it.have = round(it.have + amount);
    return amount;
  }

  function isOpenDebt(d) { return d.paid < d.qty; }

  function openDebtsByGroup(state) {
    var groups = [];
    var index = Object.create(null);
    state.debts.filter(isOpenDebt).forEach(function (d) {
      if (!(d.who in index)) { index[d.who] = { who: d.who, debts: [] }; groups.push(index[d.who]); }
      index[d.who].debts.push(d);
    });
    groups.forEach(function (gr) {
      gr.debts.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    });
    groups.sort(function (a, b) {
      return a.debts[0].date < b.debts[0].date ? -1 : a.debts[0].date > b.debts[0].date ? 1 : 0;
    });
    return groups;
  }

  function closedDebts(state) {
    return state.debts.filter(function (d) { return !isOpenDebt(d); }).reverse();
  }

  function openDebtCount(state) { return state.debts.filter(isOpenDebt).length; }

  /* ---------- lists ---------- */

  function cmpDate(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }

  function openOutings(state) {
    return state.outings.filter(function (o) { return !o.closed; }).sort(cmpDate);
  }

  function closedOutings(state) {
    return state.outings.filter(function (o) { return o.closed; }).reverse()
      .sort(function (a, b) { return cmpDate(b, a); });
  }

  function knownGroups(state) {
    var seen = Object.create(null);
    var out = [];
    for (var i = state.outings.length - 1; i >= 0; i--) {
      var w = state.outings[i].who;
      if (!seen[w]) { seen[w] = true; out.push(w); }
    }
    return out;
  }

  /* ---------- text to share ---------- */

  function fmtDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? Number(m[3]) + '.' + Number(m[2]) : (iso || '');
  }

  function outingText(o) {
    var head = [o.who, o.title, fmtDate(o.date)].filter(Boolean).join(' · ');
    var rows = o.lines.map(function (l) { return '• ' + l.name + ' × ' + l.qty + ' ' + l.unit; });
    return ['ציוד שנלקח — ' + head].concat(rows).join('\n');
  }

  function debtText(state, who) {
    var rows = [];
    openDebtsByGroup(state).forEach(function (gr) {
      if (gr.who !== who) return;
      gr.debts.forEach(function (d) {
        var from = [d.title, fmtDate(d.date)].filter(Boolean).join(', ');
        rows.push('• ' + d.name + ' × ' + round(d.qty - d.paid) + ' ' + d.unit + (from ? ' (' + from + ')' : ''));
      });
    });
    return ['שלום ' + who + ', נשאר להשלים למחסן:'].concat(rows).join('\n');
  }

  /* ---------- reading an equipment list written by people ---------- */

  function docId(text) {
    var t = str(text);
    var m = /docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]{20,})/.exec(t) ||
      /(?:drive|docs)\.google\.com\/[^\s]*[?&]id=([\w-]{20,})/.exec(t);
    return m ? m[1] : null;
  }

  var UNIT_WORDS = ['גליל', 'גלילים', 'חבילה', 'חבילות', 'ארגז', 'ארגזים', 'יחידה', 'יחידות', 'בקבוק', 'בקבוקים'];
  var NUM = '(\\d+(?:[.,]\\d+)?)';

  var NUM_WORDS = {
    'אחד': 1, 'אחת': 1, 'שתי': 2, 'שני': 2, 'שתיים': 2, 'שניים': 2, 'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'ארבעה': 4,
    'חמש': 5, 'חמישה': 5, 'שש': 6, 'שישה': 6, 'שבע': 7, 'שבעה': 7, 'שמונה': 8, 'תשע': 9, 'תשעה': 9, 'עשר': 10, 'עשרה': 10,
    'חצי': 0.5
  };
  var MATERIALS = ['גואש', 'לייקרה', 'אלבד'];
  var COLOURS = ['אדום', 'אדומה', 'לבן', 'לבנה', 'חום', 'חומה', 'סגול', 'סגולה', 'כחול', 'כחולה', 'ירוק', 'ירוקה',
    'צהוב', 'צהובה', 'שחור', 'שחורה', 'כתום', 'כתומה', 'ורוד', 'ורודה', 'זהב', 'תכלת', 'אפור', 'אפורה'];
  var SHADES = ['כהה', 'בהיר', 'בהירה'];

  function colourWord(w) {
    if (COLOURS.indexOf(w) >= 0 || SHADES.indexOf(w) >= 0) return w;
    if (w.charAt(0) === 'ו' && (COLOURS.indexOf(w.slice(1)) >= 0 || SHADES.indexOf(w.slice(1)) >= 0)) return w.slice(1);
    return null;
  }

  /* "כחול כהה ולבן" -> ["כחול כהה", "לבן"]; null when a word is not a colour */
  function colourGroups(words) {
    var groups = [];
    for (var i = 0; i < words.length; i++) {
      var c = colourWord(words[i]);
      if (!c) return null;
      if (SHADES.indexOf(c) >= 0) {
        if (!groups.length) return null;
        groups[groups.length - 1] += ' ' + c;
      } else {
        groups.push(c);
      }
    }
    return groups.length ? groups : null;
  }

  /* One item with an optional quantity: "בזנטים 130", "5 קאפות", "חבלי 4 - 4 ארגזים", "ססאל גליל" */
  function parsePart(t) {
    function row(name, qty, hasQty, extra, lead) {
      return { raw: t, name: str(name), qty: hasQty ? parseQty(qty) || 1 : 1, hasQty: !!hasQty, note: str(extra), whole: t, lead: !!lead };
    }
    var m = /^(.*?)\s*[-–—]\s+(.*)$/.exec(t);
    if (m && str(m[1])) {
      var rest = str(m[2]);
      var q = new RegExp('^' + NUM + '(?:\\s+(.*))?$').exec(rest);
      if (q) return row(m[1], q[1], true, q[2]);
      if (UNIT_WORDS.indexOf(rest) >= 0) return row(m[1], 1, true, rest);
      return row(m[1], 1, false, rest);
    }
    m = new RegExp('^' + NUM + '\\s+(\\D.*)$').exec(t);
    if (m) return row(m[2], m[1], true, '', true);

    m = new RegExp('^(.*?\\D)\\s+' + NUM + '(?:\\s+(\\D*))?$').exec(t);
    if (m) return row(m[1], m[2], true, m[3]);

    var words = t.split(' ');
    if (words.length > 1 && UNIT_WORDS.indexOf(words[words.length - 1]) >= 0) {
      return row(words.slice(0, -1).join(' '), 1, true, words[words.length - 1]);
    }
    return row(t, 1, false, '');
  }

  /* A line may hold several items: commas and plus signs separate them, a material may be followed
     by several colours ("גואש כחול שחור ורוד"), and a number before "+" counts for both sides. */
  function parseLine(line) {
    var raw = str(line);
    var note = '';
    var t = raw.replace(/\(([^)]*)\)/g, function (m, inner) {
      if (str(inner)) note = (note ? note + '; ' : '') + str(inner);
      return ' ';
    }).replace(/^[\s•*·\-–—]+/, '').replace(/\s+/g, ' ').trim();
    if (!t || !/[^\s,.;:+\-–—*]/.test(t)) return [];
    t = t.replace(/אל בד/g, 'אלבד').replace(/(\d),(\d)/g, '$1.$2').split(' ').map(function (w) {
      return Object.prototype.hasOwnProperty.call(NUM_WORDS, w) ? String(NUM_WORDS[w]) : w;
    }).join(' ');

    var out = [];
    var material = null;
    t.split(/\s*,\s*/).filter(Boolean).forEach(function (chunk) {
      var lead = null;
      chunk.split(/\s*\+\s*/).filter(Boolean).forEach(function (part, i) {
        var words = part.split(' ');
        var colours = null;
        if (MATERIALS.indexOf(words[0]) >= 0) {
          material = words[0];
          colours = words.length > 1 ? colourGroups(words.slice(1)) : null;
        } else if (material) {
          colours = colourGroups(words);
          if (!colours) material = null;
        }
        if (colours) {
          colours.forEach(function (c) {
            out.push({ raw: part, name: material + ' ' + c, qty: 1, hasQty: false, note: '', whole: material + ' ' + c });
          });
          return;
        }
        var r = parsePart(part);
        if (i === 0 && r.hasQty && r.lead) lead = r.qty;
        else if (i > 0 && !r.hasQty && lead != null) { r.qty = lead; r.hasQty = true; }
        out.push(r);
      });
    });
    out.forEach(function (r) { r.note = [note, r.note].filter(Boolean).join('; '); });
    if (out.length === 1) out[0].raw = raw;
    return out;
  }

  function parseList(text) {
    var out = [];
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (line) {
      parseLine(line).forEach(function (r) { out.push(r); });
    });
    return out;
  }

  /* Words are compared without plural endings, quote marks and final-letter forms,
     so "חבלי סיזל" finds "חבל סיזל" and "קאטר" finds "קאטרים". */
  var FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

  function stem(word) {
    var w = word.replace(/[ךםןףץ]/g, function (c) { return FINALS[c]; });
    if (w.length > 3 && (/ימ$/.test(w) || /ות$/.test(w))) return w.slice(0, -2);
    if (w.length > 3 && /[יה]$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function tokens(name) {
    return String(name).toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/["'`׳״’‘“”]/g, '')
      .replace(/[^0-9a-zא-ת.]+/g, ' ')
      .split(' ').filter(Boolean).map(stem);
  }

  /* What is written in brackets in a catalogue name is another name for it: "חבל 8 (יתר)" answers to "יתרים". */
  function aliases(name) {
    var out = [];
    String(name).replace(/\(([^)]*)\)/g, function (m, inner) { out.push(tokens(inner).join(' ')); return ''; });
    return out.filter(Boolean);
  }

  /* Same length, exactly one letter different. A missing or extra letter is not accepted:
     "ברזנטים" (tarps) must not become "בזנטים" (pegs). */
  function oneLetterApart(a, b) {
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) if (a.charAt(i) !== b.charAt(i)) diff += 1;
    return diff === 1;
  }

  function matchItem(state, name) {
    var want = tokens(name);
    if (!want.length) return null;
    var key = want.join(' ');
    var best = null;
    var bestLen = 0;
    var tie = false;
    var near = [];
    for (var i = 0; i < state.items.length; i++) {
      var it = state.items[i];
      var have = tokens(it.name);
      if (!have.length) continue;
      var haveKey = have.join(' ');
      if (haveKey === key || aliases(it.name).indexOf(key) >= 0) return it;
      if (key.length >= 5 && !/\d/.test(key) && oneLetterApart(key, haveKey)) near.push(it);
      var inside = have.every(function (tk) { return want.indexOf(tk) >= 0; });
      if (!inside) continue;
      if (have.length > bestLen) { best = it; bestLen = have.length; tie = false; }
      else if (have.length === bestLen) tie = true;
    }
    if (best && !tie) return best;
    /* a spelling slip of one letter ("אלמניה" for "הלמניה"), only when it points at one item */
    return near.length === 1 ? near[0] : null;
  }

  /* ---------- requests as they arrive on WhatsApp ---------- */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* "17.11" has no year: take the year that puts the date closest to today. */
  function readDate(text, todayIso) {
    var m = /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/.exec(str(text));
    if (!m) return '';
    var d = Number(m[1]);
    var mo = Number(m[2]);
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return '';
    if (m[3]) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad2(mo) + '-' + pad2(d);
    var t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso || today());
    var now = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3]));
    var bestYear = Number(t[1]);
    var bestGap = Infinity;
    [-1, 0, 1].forEach(function (k) {
      var y = Number(t[1]) + k;
      var gap = Math.abs(Date.UTC(y, mo - 1, d) - now);
      if (gap < bestGap) { bestGap = gap; bestYear = y; }
    });
    return bestYear + '-' + pad2(mo) + '-' + pad2(d);
  }

  /* Each request starts with a "גדוד/צוות:" line. Text without such a line is not a request (returns []). */
  function parseRequests(text, todayIso) {
    var out = [];
    var cur = null;
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (line) {
      var t = line.replace(/^\s*\[[^\]]{3,40}\]\s*[^:\n]{1,40}:\s*/, '').replace(/[*_~]/g, '').trim();
      if (!t) return;
      var m = /^([^:]{2,25}):\s*(.*)$/.exec(t);
      var key = m ? m[1] : '';
      var val = m ? str(m[2]) : '';
      if (m && /ראשג|ראשצ|ראש\s/.test(key)) { if (cur) cur.leader = val; return; }
      if (m && /גדוד|צוות/.test(key)) {
        cur = { who: val, leader: '', day: '', date: '', list: '' };
        out.push(cur);
        return;
      }
      if (!cur) return;
      if (m && /תאריך/.test(key)) { cur.date = readDate(val, todayIso); return; }
      if (m && /יום/.test(key)) { cur.day = val; return; }
      cur.list += (cur.list ? '\n' : '') + t;
    });
    return out.filter(function (r) { return r.who || r.list; });
  }

  function readList(state, text) {
    return parseList(text).map(function (r) {
      var it = matchItem(state, r.name);
      var qty = r.qty;
      var hasQty = r.hasQty;
      if (!it && r.hasQty) {
        /* "חבל 4" is an item, not four of "חבל" */
        var whole = matchItem(state, r.whole);
        if (whole) { it = whole; qty = 1; hasQty = false; }
      }
      return { raw: r.raw, name: r.name, qty: qty, hasQty: hasQty, note: r.note, itemId: it ? it.id : null };
    });
  }

  /* ---------- save, load, backup ---------- */

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function validShape(s) {
    return isObj(s) && Array.isArray(s.items) && Array.isArray(s.outings) && Array.isArray(s.debts);
  }

  /* Rebuilds the state field by field, so anything odd in a file cannot leak into the app. */
  function normalize(s) {
    var items = s.items.filter(isObj).map(function (i) {
      return {
        id: str(i.id) || uid(), name: str(i.name) || '—', cat: str(i.cat) || 'שונות', unit: str(i.unit) || UNITS[0],
        have: parseQty(i.have), counted: !!i.counted, consumable: !!i.consumable, note: str(i.note)
      };
    });
    var cats = (Array.isArray(s.cats) ? s.cats : []).map(str).filter(Boolean);
    items.forEach(function (i) { if (cats.indexOf(i.cat) < 0) cats.push(i.cat); });
    var outings = s.outings.filter(isObj).map(function (o) {
      return {
        id: str(o.id) || uid(), who: str(o.who) || '—', title: str(o.title), date: str(o.date), note: str(o.note),
        kind: o.kind === 'big' ? 'big' : 'small',
        closed: !!o.closed,
        lines: (Array.isArray(o.lines) ? o.lines : []).filter(isObj).map(function (l) {
          var q = parseQty(l.qty);
          return {
            itemId: str(l.itemId), name: str(l.name), unit: str(l.unit), qty: q,
            back: Math.min(q, parseQty(l.back)), consumable: !!l.consumable, cut: Math.min(q, parseQty(l.cut))
          };
        })
      };
    });
    var debts = s.debts.filter(isObj).map(function (d) {
      var q = parseQty(d.qty);
      return {
        id: str(d.id) || uid(), outingId: str(d.outingId), who: str(d.who) || '—', title: str(d.title), date: str(d.date),
        itemId: str(d.itemId), name: str(d.name), unit: str(d.unit), qty: q, paid: Math.min(q, parseQty(d.paid)),
        note: str(d.note)
      };
    });
    return { v: 1, cats: cats, items: items, outings: outings, debts: debts };
  }

  function copySeed(seed) { return normalize(JSON.parse(JSON.stringify(seed))); }

  function load(storage, seed) {
    var raw;
    try { raw = storage.getItem(KEY); } catch (e) { return { state: copySeed(seed), warning: true }; }
    if (raw == null) return { state: copySeed(seed), warning: false };
    try {
      var s = JSON.parse(raw);
      if (!validShape(s)) throw new Error('shape');
      return { state: normalize(s), warning: false };
    } catch (e) {
      return { state: copySeed(seed), warning: true };
    }
  }

  function save(storage, state) {
    try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }

  function exportData(state) {
    return JSON.stringify({ app: 'tsiyud', v: 1, savedAt: new Date().toISOString(), state: state });
  }

  function importData(text) {
    try {
      var f = JSON.parse(text);
      if (!isObj(f) || f.app !== 'tsiyud' || !validShape(f.state)) return { error: true };
      return { state: normalize(f.state) };
    } catch (e) {
      return { error: true };
    }
  }

  g.Logic = {
    KEY: KEY, UNITS: UNITS,
    parseQty: parseQty, today: today, fmtDate: fmtDate,
    addItem: addItem, updateItem: updateItem, setHave: setHave, setShelf: setShelf, deleteItem: deleteItem,
    outQty: outQty, owedQty: owedQty, available: available,
    createOuting: createOuting, cancelOuting: cancelOuting, canCancel: canCancel,
    setBack: setBack, allBack: allBack, missingLines: missingLines, closeOuting: closeOuting,
    payDebt: payDebt, openDebtsByGroup: openDebtsByGroup, closedDebts: closedDebts, openDebtCount: openDebtCount,
    openOutings: openOutings, closedOutings: closedOutings, knownGroups: knownGroups,
    outingText: outingText, debtText: debtText,
    docId: docId, parseRequests: parseRequests, parseList: parseList, matchItem: matchItem, readList: readList,
    load: load, save: save, exportData: exportData, importData: importData
  };
})(globalThis);
