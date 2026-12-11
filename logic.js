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
    load: load, save: save, exportData: exportData, importData: importData
  };
})(globalThis);
