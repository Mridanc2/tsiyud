/* Starting catalogue, taken from the sheet "ציוד מחנה קיץ" (item names and the "סהכ קיים" column).
   Row: [name, unit, have or null when the sheet had no count, consumable, note] */
(function (g) {
  'use strict';
  var U = "יח'", M = 'מטר', SQ = 'מ"ר', ROLL = 'גליל', BOTTLE = 'בקבוק';

  var data = [
    ['חבלים', [
      ['חבל סיזל', U, null, false],
      ['חבל 4', U, null, false],
      ['חבל 8 (יתר)', U, null, false],
      ['חבל 2', U, null, false]
    ]],
    ['עוגנים', [
      ['בזנטים', U, 162, false],
      ['קיפרים', U, 100, false]
    ]],
    ['כלי עבודה', [
      ['רתמות (תקינות)', U, 17, false],
      ['הלמניה', U, 3, false],
      ['פטישים', U, 27, false],
      ['סכינים', U, 37, false],
      ['סכין יפנית', U, null, false],
      ['אקדחי סיכות', U, 13, false],
      ['מכחולים', U, 9, false],
      ['מספריים', U, 24, false],
      ['גלגלות', U, 12, false],
      ['שאקלים', U, 3, false],
      ['מכוש', U, 1, false],
      ['אתי חפירה', U, 10, false],
      ['קאטרים', U, 14, false],
      ['mcc', U, 3, false],
      ['חבע', U, 4, false],
      ['חבד', U, 5, false],
      ['כפפות עבודה', U, null, false],
      ['דליים', U, null, false],
      ['מטפים', U, null, false],
      ["ג'ריקן", U, null, false]
    ]],
    ['בוסים', [
      ['בוסים עד 0.5', U, null, false],
      ['בוסים 0.5-1', U, null, false],
      ['בוסים 1-1.5', U, null, false],
      ['בוסים 1.5-2', U, null, false, 'בגיליון: "1.5-2100" — לבדוק'],
      ['בוסים 2-2.5', U, null, false]
    ]],
    ['לייקרה', [
      ['לייקרה אדומה', SQ, null, true],
      ['לייקרה לבנה', SQ, null, true],
      ['לייקרה חומה', SQ, null, true],
      ['לייקרה סגולה בהירה', SQ, null, true],
      ['לייקרה כחולה', SQ, null, true],
      ['לייקרה ירוקה', SQ, null, true],
      ['לייקרה צהובה', SQ, null, true],
      ['לייקרה שחורה', SQ, null, true],
      ['לייקרה זהב', SQ, null, true],
      ['לייקרה תכלת', SQ, null, true],
      ['לייקרה צבע גוף', SQ, null, true]
    ]],
    ['אלבד', [
      ['אלבד כתום', M, null, true],
      ['אלבד לבן', M, null, true],
      ['אלבד שחור', M, null, true],
      ['אלבד אדום', M, null, true],
      ['אלבד צהוב', M, null, true],
      ['אלבד כחול', M, null, true],
      ['אלבד כחול כהה', M, null, true],
      ['אלבד תכלת', M, null, true],
      ['אלבד ירוק', M, null, true],
      ['אלבד ורוד', M, null, true],
      ['אלבד סגול', M, null, true]
    ]],
    ['גואש', [
      ['גואש שחור', BOTTLE, null, true],
      ['גואש לבן', BOTTLE, null, true],
      ['גואש צהוב', BOTTLE, null, true],
      ['גואש אדום', BOTTLE, null, true],
      ['גואש כחול', BOTTLE, null, true],
      ['גואש ירוק כהה', BOTTLE, null, true],
      ['גואש ירוק בהיר', BOTTLE, null, true],
      ['גואש ורוד', BOTTLE, null, true],
      ['גואש סגול', BOTTLE, null, true],
      ['גואש חום', BOTTLE, null, true],
      ['גואש כתום', BOTTLE, null, true]
    ]],
    ['ריהוט', [
      ['שולחנות', U, null, false],
      ['ספסלים', U, 20, false],
      ['כיסאות', U, null, false],
      ['מחצלות', U, null, false]
    ]],
    ['מתכלים', [
      ['סלוטייפ', ROLL, null, true],
      ['ססאל', ROLL, 7, true],
      ['אזיקונים', U, 200, true],
      ['מסמרים', U, null, true],
      ['טושים', U, 68, true],
      ['טוש לורד', U, null, true],
      ['עפרונות', U, null, true],
      ['ספוגים', U, null, true],
      ['קרטונים', U, null, true],
      ['דיקטים', U, null, true],
      ['יוטה', M, null, true],
      ['אלומיניום', ROLL, null, true]
    ]],
    ['שונות', [
      ['pvc', U, null, false],
      ['קאפות', U, null, false],
      ['רמקול גדול', U, null, false],
      ['מיקרופון', U, null, false],
      ['דגלים של שבט שורק', U, null, false],
      ['שלטים ישנים של השבט', U, null, false],
      ['שרשראות', U, null, false],
      ['מראות', U, null, false]
    ]]
  ];

  var items = [];
  var cats = [];
  data.forEach(function (group, ci) {
    cats.push(group[0]);
    group[1].forEach(function (r, ri) {
      items.push({
        id: 's' + ci + '_' + ri, name: r[0], cat: group[0], unit: r[1],
        have: r[2] == null ? 0 : r[2], counted: r[2] != null, consumable: r[3], note: r[4] || ''
      });
    });
  });

  g.SEED = { v: 1, cats: cats, items: items, outings: [], debts: [] };
})(globalThis);
