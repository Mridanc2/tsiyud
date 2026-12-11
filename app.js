/* Screens. Every rule lives in logic.js; this file only draws the state and passes taps on. */
(function () {
  'use strict';

  var L = window.Logic;

  var storage = {
    getItem: function (k) { return window.localStorage.getItem(k); },
    setItem: function (k, v) { window.localStorage.setItem(k, v); }
  };

  var loaded = L.load(storage, window.SEED);
  var S = loaded.state;
  var loadWarning = loaded.warning;
  if (loadWarning) {
    try {
      var raw = window.localStorage.getItem(L.KEY);
      if (raw) window.localStorage.setItem(L.KEY + '-unreadable', raw);
    } catch (e) { /* storage is unavailable; nothing to keep */ }
  }
  var saveFailed = false;

  var ui = { tab: 'out', hist: false, debtHist: false, stockFilter: 'all', stockQ: '' };
  var sheet = null;

  var $ = function (id) { return document.getElementById(id); };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function item(id) {
    for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) return S.items[i];
    return null;
  }
  function outing(id) {
    for (var i = 0; i < S.outings.length; i++) if (S.outings[i].id === id) return S.outings[i];
    return null;
  }

  function commit() {
    saveFailed = !L.save(storage, S);
    render();
  }

  var toastTimer = null;
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function share(text) {
    if (navigator.share) {
      navigator.share({ text: text }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('הועתק, אפשר להדביק בוואטסאפ'); }, function () { showText(text); });
    } else {
      showText(text);
    }
  }

  function showText(text) {
    openSheet({ type: 'text', text: text });
  }

  function daysAgo(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return 0;
    var then = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((now - then) / 86400000);
  }

  function when(iso) {
    var d = daysAgo(iso);
    var base = L.fmtDate(iso);
    if (d === 0) return base + ' · היום';
    if (d === 1) return base + ' · אתמול';
    if (d === 2) return base + ' · לפני יומיים';
    if (d > 2) return base + ' · לפני ' + d + ' ימים';
    return base;
  }

  function nItems(n) { return n === 1 ? 'פריט אחד' : n + ' פריטים'; }

  function r2(n) { return Math.round(n * 100) / 100; }

  function isNumberText(v) { return /^\s*\d+([.,]\d+)?\s*$/.test(String(v)); }

  function shelf(it) { return Math.max(0, L.available(S, it.id)); }

  function stepper(prefix, id, value, extra) {
    return '<div class="stepper">' +
      '<button data-act="' + prefix + '-dec" data-id="' + esc(id) + '" aria-label="פחות">−</button>' +
      '<input inputmode="decimal" value="' + esc(value) + '" data-change="' + prefix + '-set" data-id="' + esc(id) + '" aria-label="כמות">' +
      '<button data-act="' + prefix + '-inc" data-id="' + esc(id) + '" aria-label="עוד">+</button>' +
      '</div>' + (extra || '');
  }

  /* ---------- main screens ---------- */

  function render() {
    var w = '';
    if (loadWarning) w += '<div class="msg warn">הנתונים השמורים לא נקראו, אז התחלתי מהרשימה ההתחלתית. אם יש קובץ גיבוי, אפשר לשחזר ממנו בהגדרות.</div>';
    if (saveFailed) w += '<div class="msg err">השמירה בטלפון נכשלה. כדאי לעשות גיבוי לקובץ בהגדרות.</div>';
    $('warn').innerHTML = w;

    var tabs = document.querySelectorAll('.tabs button');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('on', tabs[i].getAttribute('data-tab') === ui.tab);
    var n = L.openDebtCount(S);
    $('badge').hidden = n === 0;
    $('badge').textContent = n;

    if (ui.tab === 'out') $('main').innerHTML = viewOut();
    else if (ui.tab === 'debts') $('main').innerHTML = viewDebts();
    else renderStock();
  }

  function outingCard(o) {
    var out = o.lines.filter(function (l) { return !l.consumable && l.back < l.qty; });
    var late = daysAgo(o.date) >= 7;
    var h = '<div class="card"><div class="card-head"><span class="who" dir="auto">' + esc(o.who) + '</span>' +
      '<span class="meta' + (late ? ' late' : '') + '">' + esc(when(o.date)) + '</span></div>';
    if (o.title) h += '<div class="meta" dir="auto">' + esc(o.title) + '</div>';
    h += '<ul>';
    out.slice(0, 4).forEach(function (l) {
      h += '<li><span dir="auto">' + esc(l.name) + '</span> × ' + esc(Math.round((l.qty - l.back) * 100) / 100) + ' ' + esc(l.unit) + '</li>';
    });
    if (out.length > 4) h += '<li class="meta">ועוד ' + nItems(out.length - 4) + '</li>';
    if (!out.length) h += '<li class="ok-text">הכול חזר, נשאר רק לסגור</li>';
    h += '</ul><div class="card-actions">' +
      '<button class="btn primary" data-act="ret" data-id="' + esc(o.id) + '">החזרה</button>' +
      '<button class="btn" data-act="share-outing" data-id="' + esc(o.id) + '">שתף רשימה</button></div></div>';
    return h;
  }

  function closedCard(o) {
    var debts = S.debts.filter(function (d) { return d.outingId === o.id; });
    var h = '<div class="card"><div class="card-head"><span class="who" dir="auto">' + esc(o.who) + '</span>' +
      '<span class="meta">' + esc(L.fmtDate(o.date)) + '</span></div>';
    h += '<div class="meta" dir="auto">' + (o.kind === 'big' ? '<span class="tag green">פעולה גדולה</span> ' : '') + esc(o.title) + '</div>';
    h += '<ul>';
    o.lines.forEach(function (l) {
      h += '<li><span dir="auto">' + esc(l.name) + '</span> × ' + esc(l.qty) + ' ' + esc(l.unit) +
        (l.consumable ? ' <span class="tag amber">מתכלה</span>' : (l.back < l.qty ? ' <span class="miss-text">(חזרו ' + esc(l.back) + ')</span>' : '')) + '</li>';
    });
    var onlyUsedUp = o.lines.every(function (l) { return l.consumable; });
    h += '</ul><div class="' + (debts.length ? 'miss-text' : 'ok-text') + '">' +
      (debts.length ? 'נרשם חוב על ' + nItems(debts.length) : (onlyUsedUp ? 'מתכלים בלבד, אין מה להחזיר' : 'הכול חזר')) + '</div>' +
      (L.canCancel(S, o.id) ? '<div class="card-actions"><button class="btn link" data-act="cancel-closed" data-id="' + esc(o.id) + '">נרשם בטעות? ביטול</button></div>' : '') +
      '</div>';
    return h;
  }

  function viewOut() {
    var open = L.openOutings(S);
    var closed = L.closedOutings(S);
    var h = '<button class="btn primary big" data-act="take">+ לקיחת ציוד</button>';
    var small = open.filter(function (o) { return o.kind !== 'big'; });
    var big = open.filter(function (o) { return o.kind === 'big'; });
    if (!open.length) h += '<div class="empty">אין ציוד בחוץ</div>';
    if (small.length) h += '<h2>פעולות שבועיות, בחוץ (' + small.length + ')</h2>' + small.map(outingCard).join('');
    if (big.length) h += '<h2>פעולות גדולות, בחוץ (' + big.length + ')</h2>' + big.map(outingCard).join('');
    if (closed.length) {
      h += '<button class="btn link" data-act="toggle-hist">' + (ui.hist ? 'הסתר היסטוריה' : 'היסטוריה (' + closed.length + ')') + '</button>';
      if (ui.hist) h += closed.map(closedCard).join('');
    }
    return h;
  }

  function viewDebts() {
    var groups = L.openDebtsByGroup(S);
    var closed = L.closedDebts(S);
    var h = '<h2>חובות פתוחים</h2>';
    if (!groups.length) h += '<div class="empty">אין חובות פתוחים</div>';
    groups.forEach(function (gr) {
      h += '<div class="card"><div class="card-head"><span class="who" dir="auto">' + esc(gr.who) + '</span>' +
        '<span class="meta">' + nItems(gr.debts.length) + '</span></div>';
      gr.debts.forEach(function (d) {
        var left = Math.round((d.qty - d.paid) * 100) / 100;
        var from = [d.title, L.fmtDate(d.date)].filter(Boolean).join(', ');
        h += '<div class="debt-line"><div class="info"><div class="name"><span dir="auto">' + esc(d.name) + '</span> × ' + esc(left) + ' ' + esc(d.unit) + '</div>' +
          '<div class="sub" dir="auto">' + esc(from) + (d.note ? ' · ' + esc(d.note) : '') + (d.paid ? ' · הושלמו ' + esc(d.paid) + ' מתוך ' + esc(d.qty) : '') + '</div></div>' +
          (left > 1 ? '<button class="btn small" data-act="pay-part" data-id="' + esc(d.id) + '">חלקי</button>' : '') +
          '<button class="btn small primary" data-act="pay-all" data-id="' + esc(d.id) + '">הושלם</button></div>';
      });
      h += '<div class="card-actions"><button class="btn" data-act="share-debt" data-who="' + esc(gr.who) + '">שתף עם הקבוצה</button></div></div>';
    });
    if (closed.length) {
      h += '<button class="btn link" data-act="toggle-debt-hist">' + (ui.debtHist ? 'הסתר חובות שהושלמו' : 'חובות שהושלמו (' + closed.length + ')') + '</button>';
      if (ui.debtHist) {
        closed.forEach(function (d) {
          h += '<div class="row dim"><div class="info"><div class="name"><span dir="auto">' + esc(d.name) + '</span> × ' + esc(d.qty) + ' ' + esc(d.unit) + '</div>' +
            '<div class="sub" dir="auto">' + esc([d.who, d.title, L.fmtDate(d.date)].filter(Boolean).join(' · ')) + '</div></div><span class="ok-text">הושלם</span></div>';
        });
      }
    }
    return h;
  }

  function matches(it, q) {
    return !q || it.name.toLowerCase().indexOf(q) >= 0 || it.cat.toLowerCase().indexOf(q) >= 0;
  }

  function renderStock() {
    if (!$('stock-list')) {
      var chips = [['all', 'הכול'], ['uncounted', 'לא נספר'], ['out', 'בחוץ']];
      $('main').innerHTML =
        '<input class="search" id="stock-q" type="search" placeholder="חיפוש פריט" data-input="stock-q" value="' + esc(ui.stockQ) + '">' +
        '<div class="chips" id="stock-chips">' + chips.map(function (c) {
          return '<button class="chip" data-act="stock-filter" data-v="' + c[0] + '">' + c[1] + '</button>';
        }).join('') + '</div><div id="stock-list"></div><div class="stock-pad"></div>' +
        '<button class="fab" data-act="new-item">+ פריט</button>';
    }
    var cs = document.querySelectorAll('#stock-chips .chip');
    for (var i = 0; i < cs.length; i++) cs[i].classList.toggle('on', cs[i].getAttribute('data-v') === ui.stockFilter);

    var q = ui.stockQ.trim().toLowerCase();
    var h = '';
    var shown = 0;
    S.cats.forEach(function (cat) {
      var rows = S.items.filter(function (it) {
        if (it.cat !== cat || !matches(it, q)) return false;
        if (ui.stockFilter === 'uncounted') return !it.counted;
        if (ui.stockFilter === 'out') return L.outQty(S, it.id) > 0;
        return true;
      });
      if (!rows.length) return;
      h += '<div class="cat"><span>' + esc(cat) + '</span><span>' + rows.length + '</span></div>';
      rows.forEach(function (it) {
        shown += 1;
        var out = L.outQty(S, it.id);
        var owed = L.owedQty(S, it.id);
        var sub = esc(it.unit) + (it.counted ? ' · במחסן' : '');
        if (out) sub += ' <span class="tag green">בחוץ: ' + esc(out) + '</span>';
        if (owed) sub += ' <span class="tag red">חסר בגלל חוב: ' + esc(owed) + '</span>';
        if (!it.counted) sub += ' <span class="tag amber">לא נספר</span>';
        if (it.consumable) sub += ' <span class="tag amber">מתכלה</span>';
        h += '<div class="row"><div class="info"><div class="name" dir="auto">' + esc(it.name) + '</div><div class="sub">' + sub + '</div>' +
          (it.note ? '<div class="sub" dir="auto">' + esc(it.note) + '</div>' : '') + '</div>' +
          stepper('have', it.id, it.counted ? shelf(it) : '') +
          '<button class="more" data-act="edit-item" data-id="' + esc(it.id) + '" aria-label="עריכה">⋯</button></div>';
      });
    });
    $('stock-list').innerHTML = shown ? h : '<div class="empty">לא נמצאו פריטים</div>';
  }

  /* ---------- sheets ---------- */

  /* A sheet adds one history entry, so the phone's back button closes the sheet instead of leaving the app. */
  var sheetInHistory = false;

  function openSheet(s) {
    sheet = s;
    if (!sheetInHistory) {
      try { window.history.pushState({ sheet: true }, ''); sheetInHistory = true; } catch (e) { /* no history here */ }
    }
    renderSheet();
  }

  function closeSheet(fromBack) {
    sheet = null;
    $('sheet').hidden = true;
    $('sheet').innerHTML = '';
    if (sheetInHistory) {
      sheetInHistory = false;
      if (!fromBack) window.history.back();
    }
  }

  window.addEventListener('popstate', function () {
    if (!sheet) return;
    closeSheet(true);
    render();
  });

  function head(title) {
    return '<div class="sheet-head"><button class="icon-btn" data-act="close-sheet" aria-label="סגור">✕</button><h2>' + esc(title) + '</h2></div>';
  }

  function renderSheet() {
    var el = $('sheet');
    if (!sheet) return;
    el.hidden = false;
    if (sheet.type === 'take') el.innerHTML = sheet.imp ? sheetImport() : sheetTake();
    else if (sheet.type === 'ret') el.innerHTML = sheet.confirm ? sheetRetConfirm() : sheetRet();
    else if (sheet.type === 'item') el.innerHTML = sheetItem();
    else if (sheet.type === 'settings') el.innerHTML = sheetSettings();
    else if (sheet.type === 'text') el.innerHTML = head('להעתקה') + '<div class="sheet-body"><label class="field"><span>סמן והעתק</span><textarea readonly>' + esc(sheet.text) + '</textarea></label></div>';
    if (sheet.type === 'take' && !sheet.imp) renderTakeList();
  }

  /* take */

  function sheetTake() {
    var groups = L.knownGroups(S).slice(0, 8);
    return head('לקיחת ציוד') + '<div class="sheet-body">' +
      '<div class="chips" id="t-kind">' +
      '<button class="chip' + (sheet.kind !== 'big' ? ' on' : '') + '" data-act="take-kind" data-v="small">פעולה שבועית</button>' +
      '<button class="chip' + (sheet.kind === 'big' ? ' on' : '') + '" data-act="take-kind" data-v="big">פעולה גדולה (טיול, אירוע)</button></div>' +
      '<label class="field"><span>מי לוקח</span><input type="text" id="t-who" placeholder="למשל: שכבת ז\'" value="' + esc(sheet.who) + '" autocomplete="off"></label>' +
      (groups.length ? '<div class="chips">' + groups.map(function (gname) {
        return '<button class="chip" data-act="pick-who" data-v="' + esc(gname) + '" dir="auto">' + esc(gname) + '</button>';
      }).join('') + '</div>' : '') +
      '<label class="field"><span>לאיזו פעולה (לא חובה)</span><input type="text" id="t-title" value="' + esc(sheet.title) + '" autocomplete="off"></label>' +
      '<label class="field"><span>תאריך</span><input type="date" id="t-date" value="' + esc(sheet.date) + '"></label>' +
      (sheet.queue ? '<div class="msg warn">בקשה ' + (sheet.qi + 1) + ' מתוך ' + sheet.queue.length +
        (sheet.qi + 1 < sheet.queue.length ? ' · <button class="btn small" data-act="queue-skip">דלג לבקשה הבאה</button>' : '') + '</div>' : '') +
      '<div class="card"><div class="name">קיבלת את רשימת הציוד בהודעה או בקישור?</div>' +
      '<label class="field"><span>הדבק כאן קישור למסמך גוגל, הודעות בקשה מוואטסאפ, או רשימה</span>' +
      '<textarea id="t-src" class="src" rows="2" dir="auto" autocomplete="off"></textarea></label>' +
      '<div id="imp-msg"></div>' +
      '<button class="btn primary" id="imp-go" data-act="imp-go">מלא ציוד מהרשימה</button></div>' +
      '<div id="t-err"></div>' +
      '<input class="search" id="t-q" type="search" placeholder="חיפוש פריט" data-input="t-q">' +
      '<div class="chips"><button class="chip" id="t-only" data-act="take-only"></button></div>' +
      '<div id="t-list"></div></div>' +
      '<div class="sheet-foot"><button class="btn primary" id="t-save" data-act="save-take"></button></div>';
  }

  function keepTakeFields() {
    if (!$('t-who')) return;
    sheet.who = $('t-who').value;
    sheet.title = $('t-title').value;
    sheet.date = $('t-date').value;
  }

  function impMsg(kind, text) {
    if ($('imp-msg')) $('imp-msg').innerHTML = text ? '<div class="msg ' + kind + '">' + esc(text) + '</div>' : '';
  }

  /* A Google Doc shared as "anyone with the link" can be read straight from the phone.
     Only its text comes back; the document's title is not part of it. */
  function fetchDoc(id) {
    return fetch('https://docs.google.com/document/d/' + encodeURIComponent(id) + '/export?format=txt').then(function (r) {
      if (!r.ok) throw new Error('closed');
      return r.text();
    }).then(function (text) {
      if (/^s*<(!doctype|html)/i.test(text)) throw new Error('closed');
      return { text: text, title: '' };
    });
  }

  function startImport() {
    var src = $('t-src').value.trim();
    if (!src) { impMsg('err', 'צריך להדביק קישור או רשימה'); return; }
    keepTakeFields();
    var id = L.docId(src);
    if (!id) {
      if (/^https?:\/\/\S+$/.test(src)) { impMsg('err', 'זה לא קישור למסמך גוגל. אפשר להדביק את הרשימה עצמה.'); return; }
      readText(src);
      return;
    }
    var mine = sheet;
    $('imp-go').disabled = true;
    impMsg('warn', 'קורא את המסמך…');
    fetchDoc(id).then(function (doc) {
      if (sheet !== mine) return;
      readText(doc.text, true);
    }, function () {
      if (sheet !== mine) return;
      if ($('imp-go')) $('imp-go').disabled = false;
      impMsg('err', 'לא הצלחתי לקרוא את המסמך. או שאין קליטה, או שהוא לא משותף ל"כל מי שיש לו את הקישור". אפשר להעתיק את הרשימה מהמסמך ולהדביק אותה כאן.');
    });
  }

  /* Several WhatsApp requests become a queue of takes, one per group. Anything else is one list. */
  function readText(text, fromDoc) {
    var reqs = L.parseRequests(text, L.today());
    if (!reqs.length) {
      if (fromDoc) sheet.kind = 'big';
      showImport(text, '');
      return;
    }
    sheet.kind = 'small';
    sheet.queue = reqs;
    sheet.qi = 0;
    loadRequest();
  }

  function loadRequest() {
    var req = sheet.queue[sheet.qi];
    sheet.who = req.who + (req.leader ? ' (' + req.leader + ')' : '');
    sheet.title = req.day ? 'פעולת יום ' + req.day : '';
    if (req.date) sheet.date = req.date;
    sheet.qty = {};
    sheet.q = '';
    sheet.only = false;
    sheet.imp = null;
    showImport(req.list, 'בקשה ' + (sheet.qi + 1) + ' מתוך ' + sheet.queue.length + ' · ' + sheet.who);
  }

  function nextRequest() {
    var queue = sheet.queue;
    var qi = sheet.qi + 1;
    sheet = { type: 'take', kind: 'small', who: '', title: '', date: L.today(), qty: {}, q: '', open: {}, only: false, queue: queue, qi: qi };
    loadRequest();
  }

  function showImport(text, title) {
    var rows = L.readList(S, text).map(function (r) {
      return { raw: r.raw, name: r.name, qty: r.qty, hasQty: r.hasQty, note: r.note, itemId: r.itemId, add: true };
    });
    if (!rows.length) {
      if (sheet.queue) renderSheet();
      if ($('imp-go')) $('imp-go').disabled = false;
      impMsg('err', sheet.queue ? 'בבקשה הזו לא מצאתי ציוד' : 'לא מצאתי שורות ציוד ברשימה');
      return;
    }
    sheet.imp = { rows: rows, title: title };
    renderSheet();
  }

  function impRow(r, i) {
    var it = r.itemId ? item(r.itemId) : null;
    var sub = '';
    if (it && it.name !== r.raw) sub = 'נכתב: ' + esc(r.raw);
    else if (!it && r.raw !== r.name) sub = 'נכתב: ' + esc(r.raw);
    if (!r.hasQty) sub += (sub ? ' · ' : '') + '<span class="tag amber">בלי כמות</span>';
    if (it && it.counted) sub += (sub ? ' · ' : '') + 'זמין: ' + esc(L.available(S, it.id));
    return '<div class="row' + (it ? ' picked' : '') + '">' +
      (it ? '' : '<input type="checkbox" class="pick" data-change="imp-add" data-id="' + i + '"' + (r.add ? ' checked' : '') + ' aria-label="להוסיף">') +
      '<div class="info"><div class="name" dir="auto">' + esc(it ? it.name : r.name) + '</div>' +
      (sub ? '<div class="sub" dir="auto">' + sub + '</div>' : '') + '</div>' +
      stepper('imp', i, r.qty) + '</div>';
  }

  function sheetImport() {
    var rows = sheet.imp.rows;
    var known = '';
    var fresh = '';
    var nKnown = 0;
    var nFresh = 0;
    rows.forEach(function (r, i) {
      if (r.itemId) { known += impRow(r, i); nKnown += 1; } else { fresh += impRow(r, i); nFresh += 1; }
    });
    return head('הציוד שזוהה') + '<div class="sheet-body">' +
      (sheet.imp.title ? '<div class="who" dir="auto">' + esc(sheet.imp.title) + '</div>' : '') +
      '<p class="meta">בדוק את הכמויות ותקן מה שצריך. כמות 0 לא תיכנס ללקיחה.</p>' +
      (nKnown ? '<h2>זוהו מהמלאי (' + nKnown + ')</h2>' + known : '') +
      (nFresh ? '<h2>לא נמצאו במלאי (' + nFresh + ')</h2>' +
        '<p class="meta">מה שמסומן יתווסף למלאי כפריט חדש תחת "שונות" וייכנס ללקיחה.</p>' +
        '<div class="chips"><button class="chip" data-act="imp-all">סמן הכול</button><button class="chip" data-act="imp-none">בטל הכול</button></div>' + fresh : '') +
      '</div><div class="sheet-foot"><button class="btn" data-act="imp-cancel">חזרה</button>' +
      '<button class="btn primary" data-act="imp-apply">הכנס ללקיחה</button></div>';
  }

  function applyImport() {
    var n = 0;
    sheet.imp.rows.forEach(function (r) {
      if (!(r.qty > 0)) return;
      var id = r.itemId;
      if (!id) {
        if (!r.add) return;
        var made = L.addItem(S, { name: r.name, cat: 'שונות', unit: L.UNITS[0], note: r.note });
        if (!made) made = S.items.filter(function (x) { return x.cat === 'שונות' && x.name === r.name.trim(); })[0];
        if (!made) return;
        id = made.id;
      }
      sheet.qty[id] = r2((sheet.qty[id] || 0) + r.qty);
      n += 1;
    });
    sheet.imp = null;
    sheet.only = true;
    sheet.q = '';
    saveFailed = !L.save(storage, S);
    renderSheet();
    toast(n ? 'נכנסו ' + nItems(n) + ' ללקיחה' : 'לא נכנס אף פריט');
  }

  function impStep(el, delta) {
    var r = sheet.imp.rows[Number(el.getAttribute('data-id'))];
    if (!r) return;
    r.qty = Math.max(0, r2(r.qty + delta));
    el.parentNode.querySelector('input').value = r.qty;
  }

  function impCheckAll(on) {
    sheet.imp.rows.forEach(function (r) { r.add = on; });
    var boxes = document.querySelectorAll('#sheet .pick');
    for (var i = 0; i < boxes.length; i++) boxes[i].checked = on;
  }

  function takeCount() {
    var n = 0;
    for (var id in sheet.qty) if (sheet.qty[id] > 0) n += 1;
    return n;
  }

  function renderTakeList() {
    var q = sheet.q.trim().toLowerCase();
    var n = takeCount();
    var h = '';
    var shown = 0;
    S.cats.forEach(function (cat) {
      var rows = S.items.filter(function (it) {
        if (it.cat !== cat) return false;
        if (sheet.only) return sheet.qty[it.id] > 0;
        return matches(it, q);
      });
      if (!rows.length) return;
      var picked = rows.filter(function (it) { return sheet.qty[it.id] > 0; }).length;
      var isOpen = !!q || sheet.only || !!sheet.open[cat];
      h += '<button class="cat" data-act="take-cat" data-v="' + esc(cat) + '"><span>' + (isOpen ? '▾ ' : '◂ ') + esc(cat) + '</span>' +
        '<span>' + (picked ? picked + ' נבחרו' : rows.length) + '</span></button>';
      if (!isOpen) return;
      rows.forEach(function (it) {
        shown += 1;
        var v = sheet.qty[it.id] || 0;
        var sub = esc(it.unit);
        if (it.counted) sub += ' · זמין: ' + esc(L.available(S, it.id));
        if (it.consumable) sub += ' <span class="tag amber">מתכלה</span>';
        h += '<div class="row' + (v > 0 ? ' picked' : '') + '"><div class="info"><div class="name" dir="auto">' + esc(it.name) + '</div><div class="sub">' + sub + '</div></div>' +
          stepper('take', it.id, v) + '</div>';
      });
    });
    if (sheet.only && !n) h = '<div class="empty">עוד לא נבחרו פריטים</div>';
    else if (q && !shown) h = '<div class="empty">לא נמצאו פריטים</div>';
    $('t-list').innerHTML = h;
    takeLabels();
  }

  function takeLabels() {
    var n = takeCount();
    $('t-only').textContent = sheet.only ? 'הצג את כל הפריטים' : 'הצג רק מה שנבחר (' + n + ')';
    $('t-only').classList.toggle('on', !!sheet.only);
    $('t-save').textContent = n ? 'שמור לקיחה (' + nItems(n) + ')' : 'שמור לקיחה';
  }

  function takeSet(id, v) {
    sheet.qty[id] = L.parseQty(v);
    renderTakeList();
  }

  function saveTake(force) {
    sheet.who = $('t-who').value;
    sheet.title = $('t-title').value;
    sheet.date = $('t-date').value;
    var lines = [];
    S.items.forEach(function (it) { if (sheet.qty[it.id] > 0) lines.push({ itemId: it.id, qty: sheet.qty[it.id] }); });
    var r = L.createOuting(S, { who: sheet.who, title: sheet.title, date: sheet.date, kind: sheet.kind, lines: lines, force: force });
    var err = $('t-err');
    if (r.error === 'who') {
      err.innerHTML = '<div class="msg err">צריך לכתוב מי לוקח</div>';
      $('t-who').focus();
      err.scrollIntoView({ block: 'center' });
    } else if (r.error === 'lines') {
      err.innerHTML = '<div class="msg err">עוד לא נבחרו פריטים</div>';
      err.scrollIntoView({ block: 'center' });
    } else if (r.error === 'over') {
      err.innerHTML = '<div class="msg warn">לפי המלאי אין מספיק מ: ' + esc(r.items.join(', ')) + '<br><br>' +
        '<button class="btn" data-act="save-take-force">לקחת בכל זאת</button></div>';
      err.scrollIntoView({ block: 'center' });
    } else if (sheet.queue && sheet.qi + 1 < sheet.queue.length) {
      ui.tab = 'out';
      commit();
      nextRequest();
      toast('נשמר. עוברים לבקשה הבאה');
    } else {
      closeSheet();
      ui.tab = 'out';
      commit();
      toast(r.outing.closed ? 'נשמר. רק מתכלים, אין מה להחזיר' : 'הלקיחה נשמרה');
    }
  }

  /* return */

  function sheetRet() {
    var o = outing(sheet.id);
    if (!o) return head('החזרה') + '<div class="sheet-body"><div class="empty">הפעולה לא נמצאה</div></div>';
    var h = head('החזרה') + '<div class="sheet-body">' +
      '<div class="who" dir="auto">' + esc(o.who) + '</div><div class="meta" dir="auto">' + esc([o.title, when(o.date)].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="chips"><button class="chip" data-act="ret-all">הכול חזר</button></div>';
    o.lines.forEach(function (l) {
      if (l.consumable) {
        h += '<div class="row dim"><div class="info"><div class="name" dir="auto">' + esc(l.name) + '</div><div class="sub">' + esc(l.qty) + ' ' + esc(l.unit) + ' · מתכלה, לא חוזר</div></div></div>';
        return;
      }
      h += '<div class="row' + (l.back >= l.qty ? ' full' : '') + '"><div class="info"><div class="name" dir="auto">' + esc(l.name) + '</div>' +
        '<div class="sub">לקחו ' + esc(l.qty) + ' ' + esc(l.unit) + '</div></div>' +
        stepper('ret', l.itemId, l.back, '<span class="of">חזרו</span>') + '</div>';
    });
    h += '<p><button class="btn link" data-act="cancel-outing">הלקיחה נרשמה בטעות? ביטול</button></p></div>' +
      '<div class="sheet-foot"><button class="btn" data-act="close-sheet">שמור בינתיים</button>' +
      '<button class="btn primary" data-act="ret-close">סגור פעולה</button></div>';
    return h;
  }

  function sheetRetConfirm() {
    var o = outing(sheet.id);
    var miss = o ? L.missingLines(o) : [];
    var h = head('לא הכול חזר') + '<div class="sheet-body">' +
      '<div class="msg warn">מה שלא חזר יירשם כחוב על <b dir="auto">' + esc(o ? o.who : '') + '</b> וירד מהמלאי עד שישלימו.</div>';
    miss.forEach(function (l) {
      h += '<div class="card"><div class="name"><span dir="auto">' + esc(l.name) + '</span> × ' + esc(Math.round((l.qty - l.back) * 100) / 100) + ' ' + esc(l.unit) + '</div>' +
        '<label class="field"><span>הערה (לא חובה)</span><input type="text" data-note="' + esc(l.itemId) + '" placeholder="למשל: נשבר, אבד בשטח" autocomplete="off"></label></div>';
    });
    h += '</div><div class="sheet-foot"><button class="btn" data-act="ret-back">חזרה</button>' +
      '<button class="btn primary" data-act="ret-confirm">סגור ורשום חוב</button></div>';
    return h;
  }

  function retSet(itemId, v) {
    L.setBack(S, sheet.id, itemId, v);
    saveFailed = !L.save(storage, S);
    renderSheet();
  }

  function finishRet(notes) {
    var debts = L.closeOuting(S, sheet.id, notes);
    closeSheet();
    commit();
    toast(debts.length ? 'הפעולה נסגרה. נרשם חוב על ' + nItems(debts.length) : 'הפעולה נסגרה, הכול חזר');
  }

  /* item */

  function sheetItem() {
    var it = sheet.id ? item(sheet.id) : null;
    var v = it || { name: '', cat: sheet.cat || '', unit: L.UNITS[0], have: '', consumable: false, note: '' };
    return head(it ? 'עריכת פריט' : 'פריט חדש') + '<div class="sheet-body"><div id="i-err"></div>' +
      '<label class="field"><span>שם</span><input type="text" id="i-name" value="' + esc(v.name) + '" autocomplete="off"></label>' +
      '<label class="field"><span>קטגוריה</span><input type="text" id="i-cat" list="i-cats" value="' + esc(v.cat) + '" autocomplete="off">' +
      '<datalist id="i-cats">' + S.cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label>' +
      '<label class="field"><span>יחידה</span><select id="i-unit">' + L.UNITS.map(function (u) {
        return '<option' + (u === v.unit ? ' selected' : '') + '>' + esc(u) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>כמה יש במחסן' + (it && L.outQty(S, it.id) ? ' (בלי ' + esc(L.outQty(S, it.id)) + ' שבחוץ)' : '') + '</span><input type="text" inputmode="decimal" id="i-have" value="' + esc(it ? (it.counted ? shelf(it) : '') : '') + '" placeholder="' + (it && !it.counted ? 'לא נספר' : '') + '"></label>' +
      '<label class="check"><input type="checkbox" id="i-cons"' + (v.consumable ? ' checked' : '') + '><span>מתכלה (נגמר בשימוש, לא מחזירים)</span></label>' +
      '<label class="field"><span>הערה</span><input type="text" id="i-note" value="' + esc(v.note) + '" autocomplete="off"></label>' +
      (it ? '<button class="btn danger" data-act="delete-item">מחיקת הפריט</button>' : '') +
      '</div><div class="sheet-foot"><button class="btn primary" data-act="save-item">שמור</button></div>';
  }

  function saveItem() {
    var data = {
      name: $('i-name').value, cat: $('i-cat').value, unit: $('i-unit').value,
      consumable: $('i-cons').checked, note: $('i-note').value
    };
    var haveText = $('i-have').value.trim();
    if (!data.name.trim()) { $('i-err').innerHTML = '<div class="msg err">צריך שם לפריט</div>'; return; }
    if (haveText !== '' && !isNumberText(haveText)) { $('i-err').innerHTML = '<div class="msg err">הכמות צריכה להיות מספר</div>'; return; }
    if (!sheet.id && haveText !== '') data.have = haveText;
    if (sheet.id) {
      L.updateItem(S, sheet.id, data);
      if (haveText !== '') L.setShelf(S, sheet.id, haveText);
    } else if (!L.addItem(S, data)) {
      $('i-err').innerHTML = '<div class="msg err">כבר יש פריט בשם הזה בקטגוריה הזו</div>';
      return;
    }
    closeSheet();
    commit();
    toast('נשמר');
  }

  /* settings */

  function sheetSettings() {
    return head('הגדרות') + '<div class="sheet-body">' +
      '<div class="msg warn">הכול נשמר בטלפון הזה בלבד. כדאי לעשות גיבוי מדי פעם, ובטח לפני החלפת טלפון.</div>' +
      '<p><button class="btn big" data-act="backup">גיבוי לקובץ</button></p>' +
      '<p><button class="btn big" data-act="restore">שחזור מקובץ גיבוי</button></p>' +
      '<p class="meta">פריטים ברשימה: ' + S.items.length + ' · פעולות פתוחות: ' + L.openOutings(S).length + ' · חובות פתוחים: ' + L.openDebtCount(S) + '</p>' +
      '</div>';
  }

  function backup() {
    var blob = new Blob([L.exportData(S)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tsiyud-' + L.today() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('קובץ הגיבוי ירד לטלפון');
  }

  function restoreFrom(file) {
    var reader = new FileReader();
    reader.onerror = function () { toast('לא הצלחתי לקרוא את הקובץ'); };
    reader.onload = function () {
      var r = L.importData(String(reader.result));
      if (r.error) { window.alert('זה לא קובץ גיבוי של האפליקציה. לא שיניתי כלום.'); return; }
      if (!window.confirm('לשחזר מהקובץ? מה שיש עכשיו באפליקציה יוחלף במה שבקובץ.')) return;
      S = r.state;
      loadWarning = false;
      closeSheet();
      commit();
      toast('שוחזר מהגיבוי');
    };
    reader.readAsText(file);
  }

  /* ---------- taps ---------- */

  var acts = {
    'settings': function () { openSheet({ type: 'settings' }); },
    'close-sheet': function () { closeSheet(); render(); },
    'toggle-hist': function () { ui.hist = !ui.hist; render(); },
    'toggle-debt-hist': function () { ui.debtHist = !ui.debtHist; render(); },

    'take': function () { openSheet({ type: 'take', kind: 'small', who: '', title: '', date: L.today(), qty: {}, q: '', open: {}, only: false }); },
    'take-kind': function (el) {
      sheet.kind = el.getAttribute('data-v') === 'big' ? 'big' : 'small';
      var chips = document.querySelectorAll('#t-kind .chip');
      for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('on', chips[i].getAttribute('data-v') === sheet.kind);
    },
    'pick-who': function (el) { $('t-who').value = el.getAttribute('data-v'); },
    'take-cat': function (el) { var c = el.getAttribute('data-v'); sheet.open[c] = !sheet.open[c]; renderTakeList(); },
    'take-only': function () { sheet.only = !sheet.only; renderTakeList(); },
    'take-inc': function (el) { var id = el.getAttribute('data-id'); takeSet(id, (sheet.qty[id] || 0) + 1); },
    'take-dec': function (el) { var id = el.getAttribute('data-id'); takeSet(id, Math.max(0, (sheet.qty[id] || 0) - 1)); },
    'imp-go': startImport,
    'queue-skip': function () { if (sheet.queue && sheet.qi + 1 < sheet.queue.length) nextRequest(); },
    'imp-inc': function (el) { impStep(el, 1); },
    'imp-dec': function (el) { impStep(el, -1); },
    'imp-all': function () { impCheckAll(true); },
    'imp-none': function () { impCheckAll(false); },
    'imp-cancel': function () { sheet.imp = null; renderSheet(); },
    'imp-apply': applyImport,
    'save-take': function () { saveTake(false); },
    'save-take-force': function () { saveTake(true); },
    'share-outing': function (el) { var o = outing(el.getAttribute('data-id')); if (o) share(L.outingText(o)); },

    'ret': function (el) { openSheet({ type: 'ret', id: el.getAttribute('data-id'), confirm: false }); },
    'ret-inc': function (el) { var l = retLine(el); if (l) retSet(l.itemId, l.back + 1); },
    'ret-dec': function (el) { var l = retLine(el); if (l) retSet(l.itemId, Math.max(0, l.back - 1)); },
    'ret-all': function () { L.allBack(S, sheet.id); saveFailed = !L.save(storage, S); renderSheet(); },
    'ret-close': function () {
      var o = outing(sheet.id);
      if (!o) { closeSheet(); render(); return; }
      if (L.missingLines(o).length) { sheet.confirm = true; renderSheet(); } else finishRet({});
    },
    'ret-back': function () { sheet.confirm = false; renderSheet(); },
    'ret-confirm': function (el) {
      el.disabled = true;
      var notes = {};
      var inputs = document.querySelectorAll('#sheet [data-note]');
      for (var i = 0; i < inputs.length; i++) notes[inputs[i].getAttribute('data-note')] = inputs[i].value;
      finishRet(notes);
    },
    'cancel-outing': function () {
      if (!window.confirm('לבטל את הלקיחה הזו? היא תימחק כאילו לא נרשמה.')) return;
      L.cancelOuting(S, sheet.id);
      closeSheet();
      commit();
      toast('הלקיחה בוטלה');
    },

    'pay-all': function (el) {
      var debt = S.debts.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (!debt) return;
      if (!window.confirm(debt.who + ' השלימו ' + debt.name + ' × ' + r2(debt.qty - debt.paid) + '?\nהחוב ייסגר והמלאי יעודכן.')) return;
      el.disabled = true;
      L.payDebt(S, debt.id, Infinity);
      commit();
      toast('סומן כהושלם, המלאי עודכן');
    },
    'pay-part': function (el) {
      var id = el.getAttribute('data-id');
      var d = S.debts.filter(function (x) { return x.id === id; })[0];
      if (!d) return;
      var ans = window.prompt('כמה הושלמו מתוך ' + (Math.round((d.qty - d.paid) * 100) / 100) + '?', '1');
      if (ans == null) return;
      if (L.payDebt(S, id, ans) > 0) { commit(); toast('עודכן'); }
    },
    'share-debt': function (el) { share(L.debtText(S, el.getAttribute('data-who'))); },

    'stock-filter': function (el) { ui.stockFilter = el.getAttribute('data-v'); renderStock(); },
    'have-inc': function (el) { var it = item(el.getAttribute('data-id')); if (it) { L.setShelf(S, it.id, shelf(it) + 1); commit(); } },
    'have-dec': function (el) { var it = item(el.getAttribute('data-id')); if (it) { L.setShelf(S, it.id, Math.max(0, shelf(it) - 1)); commit(); } },
    'edit-item': function (el) { openSheet({ type: 'item', id: el.getAttribute('data-id') }); },
    'new-item': function () { openSheet({ type: 'item', id: null }); },
    'save-item': saveItem,
    'delete-item': function () {
      var it = item(sheet.id);
      if (!it) return;
      if (L.outQty(S, it.id) > 0 || L.owedQty(S, it.id) > 0) { window.alert('אי אפשר למחוק: הפריט בחוץ או בחוב פתוח.'); return; }
      if (!window.confirm('למחוק את "' + it.name + '" מהרשימה?')) return;
      L.deleteItem(S, it.id);
      closeSheet();
      commit();
      toast('נמחק');
    },

    'cancel-closed': function (el) {
      if (!window.confirm('לבטל את הלקיחה הזו? היא תימחק והמלאי יחזור למה שהיה.')) return;
      if (L.cancelOuting(S, el.getAttribute('data-id'))) { commit(); toast('הלקיחה בוטלה'); }
    },

    'backup': backup,
    'restore': function () { $('file').value = ''; $('file').click(); }
  };

  function retLine(el) {
    var o = outing(sheet.id);
    var id = el.getAttribute('data-id');
    if (!o) return null;
    for (var i = 0; i < o.lines.length; i++) if (o.lines[i].itemId === id) return o.lines[i];
    return null;
  }

  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-tab]');
    if (tab) {
      ui.tab = tab.getAttribute('data-tab');
      $('main').innerHTML = '';
      $('main').scrollTop = 0;
      render();
      return;
    }
    var el = e.target.closest('[data-act]');
    if (el && !el.disabled && acts[el.getAttribute('data-act')]) acts[el.getAttribute('data-act')](el);
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'file') { if (el.files && el.files[0]) restoreFrom(el.files[0]); return; }
    var kind = el.getAttribute && el.getAttribute('data-change');
    var id = kind && el.getAttribute('data-id');
    if (!kind) return;
    /* A redraw here would remove the button the finger is already on, and that tap would be lost.
       So a typed number only updates its own row. */
    var row = el.closest('.row');
    if (kind === 'have-set') {
      var it = item(id);
      if (!it) return;
      if (isNumberText(el.value)) { L.setShelf(S, id, el.value); saveFailed = !L.save(storage, S); }
      el.value = it.counted ? shelf(it) : '';
    } else if ((kind === 'imp-set' || kind === 'imp-add') && sheet && sheet.imp) {
      var ir = sheet.imp.rows[Number(id)];
      if (!ir) return;
      if (kind === 'imp-add') ir.add = el.checked;
      else { if (isNumberText(el.value)) ir.qty = L.parseQty(el.value); el.value = ir.qty; }
    } else if (kind === 'take-set' && sheet && sheet.type === 'take') {
      sheet.qty[id] = isNumberText(el.value) ? L.parseQty(el.value) : (sheet.qty[id] || 0);
      el.value = sheet.qty[id];
      if (row) row.classList.toggle('picked', sheet.qty[id] > 0);
      takeLabels();
    } else if (kind === 'ret-set' && sheet && sheet.type === 'ret') {
      if (isNumberText(el.value)) { L.setBack(S, sheet.id, id, el.value); saveFailed = !L.save(storage, S); }
      var o = outing(sheet.id);
      var line = o && o.lines.filter(function (l) { return l.itemId === id; })[0];
      if (line) { el.value = line.back; if (row) row.classList.toggle('full', line.back >= line.qty); }
    }
  });

  document.addEventListener('input', function (e) {
    var kind = e.target.getAttribute && e.target.getAttribute('data-input');
    if (kind === 'stock-q') { ui.stockQ = e.target.value; renderStock(); }
    else if (kind === 't-q' && sheet && sheet.type === 'take') { sheet.q = e.target.value; if (sheet.q) sheet.only = false; renderTakeList(); }
  });

  document.addEventListener('focusin', function (e) {
    if (e.target.matches && e.target.matches('.stepper input')) e.target.select();
  });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  render();
})();
