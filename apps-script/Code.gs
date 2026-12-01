/**
 * หลังบ้านรายรับรายจ่าย: Google Apps Script ผูกกับ Google Sheet
 * แก้ TOKEN ด้านล่างเป็นรหัสผ่านของคุณ (โค้ดนี้อยู่ใน Google ของคุณเท่านั้น อย่า commit รหัสจริงลง GitHub)
 *
 * ชีต transactions: id | date | type | text(ไม่บังคับ) | amount | category(บังคับ)
 * ชีต categories  : id | type | name   (master data หมวดหมู่)
 */
const TOKEN = 'ใส่รหัสผ่านของคุณตรงนี้';

const TX_SHEET = 'transactions';
const TX_HEADERS = ['id', 'date', 'type', 'text', 'amount', 'category'];
const CAT_SHEET = 'categories';
const CAT_HEADERS = ['id', 'type', 'name'];

const DEFAULT_CATEGORIES = [
  ['expense', 'อาหาร'], ['expense', 'เดินทาง'], ['expense', 'ที่พัก/ค่าน้ำค่าไฟ'],
  ['expense', 'ช้อปปิ้ง'], ['expense', 'สุขภาพ'], ['expense', 'บันเทิง'], ['expense', 'อื่น ๆ'],
  ['income', 'เงินเดือน'], ['income', 'โบนัส'], ['income', 'รายได้เสริม'], ['income', 'อื่น ๆ'],
];

function txSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TX_SHEET);
  if (!sh) {
    sh = ss.insertSheet(TX_SHEET);
    sh.appendRow(TX_HEADERS);
    sh.setFrozenRows(1);
  } else if (sh.getRange(1, 6).getValue() !== 'category') {
    sh.getRange(1, 6).setValue('category'); // อัปเกรดชีตเดิมที่ยังไม่มีคอลัมน์หมวดหมู่
  }
  return sh;
}

function catSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CAT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CAT_SHEET);
    sh.appendRow(CAT_HEADERS);
    sh.setFrozenRows(1);
    DEFAULT_CATEGORIES.forEach(c => sh.appendRow([Utilities.getUuid(), c[0], c[1]]));
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== TOKEN) return json_({ error: 'unauthorized' });
  const txRows = txSheet_().getDataRange().getValues().slice(1);
  const catRows = catSheet_().getDataRange().getValues().slice(1);
  const tz = Session.getScriptTimeZone();
  return json_({
    transactions: txRows.filter(r => r[0]).map(r => ({
      id: String(r[0]),
      date: (r[1] && typeof r[1].getTime === 'function') ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd HH:mm') : String(r[1]),
      type: r[2],
      text: r[3],
      amount: (r[2] === 'expense' ? -1 : 1) * Number(r[4]),
      category: String(r[5] || ''),
    })),
    categories: catRows.filter(r => r[0]).map(r => ({ id: String(r[0]), type: r[1], name: r[2] })),
  });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (_) { return json_({ error: 'bad json' }); }
  if (body.token !== TOKEN) return json_({ error: 'unauthorized' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    switch (body.action) {
      case 'add': {
        const sh = txSheet_();
        const items = Array.isArray(body.items) ? body.items : [body];
        let n = 0;
        items.forEach(t => {
          const amount = Math.round(Math.abs(Number(t.amount)) * 100) / 100;
          const text = String(t.text || '').trim().slice(0, 200);
          const category = String(t.category || '').trim().slice(0, 100);
          if (!['income', 'expense'].includes(t.type) || !category || !(amount > 0)) return;
          sh.appendRow([Utilities.getUuid(), new Date(), t.type, text, amount, category]);
          n++;
        });
        return json_(n ? { inserted: n } : { error: 'ข้อมูลไม่ถูกต้อง' });
      }
      case 'update': {
        const sh = txSheet_();
        const amount = Math.round(Math.abs(Number(body.amount)) * 100) / 100;
        const text = String(body.text || '').trim().slice(0, 200);
        const category = String(body.category || '').trim().slice(0, 100);
        if (!['income', 'expense'].includes(body.type) || !category || !(amount > 0)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const last = sh.getLastRow();
        const ids = last < 2 ? [] : sh.getRange(1, 1, last, 1).getValues().map(r => String(r[0]));
        const idx = ids.indexOf(String(body.id));
        if (idx < 1) return json_({ error: 'ไม่พบรายการ' });
        // คอลัมน์ 3-6 = type, text, amount, category (คงวันที่เดิมไว้)
        sh.getRange(idx + 1, 3, 1, 4).setValues([[body.type, text, amount, category]]);
        return json_({ ok: true });
      }
      case 'delete':
        deleteById_(txSheet_(), body.id);
        return json_({ ok: true });
      case 'addCategory': {
        const sh = catSheet_();
        const name = String(body.name || '').trim().slice(0, 100);
        if (!['income', 'expense'].includes(body.type) || !name) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const dup = sh.getDataRange().getValues().slice(1).some(r => r[1] === body.type && r[2] === name);
        if (dup) return json_({ error: 'มีหมวดหมู่นี้อยู่แล้ว' });
        sh.appendRow([Utilities.getUuid(), body.type, name]);
        return json_({ ok: true });
      }
      case 'deleteCategory':
        // รายการเก่าที่ใช้หมวดหมู่นี้ยังอยู่ครบ (เก็บชื่อหมวดไว้ในรายการ)
        deleteById_(catSheet_(), body.id);
        return json_({ ok: true });
      default:
        return json_({ error: 'unknown action' });
    }
  } finally {
    lock.releaseLock();
  }
}

function deleteById_(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return;
  const ids = sh.getRange(1, 1, last, 1).getValues().map(r => String(r[0]));
  const idx = ids.indexOf(String(id));
  if (idx > 0) sh.deleteRow(idx + 1); // idx 0 คือหัวตาราง
}
