/**
 * หลังบ้านรายรับรายจ่าย: Google Apps Script ผูกกับ Google Sheet
 * ตั้งค่า token ที่ Project Settings > Script properties: TOKEN = รหัสลับของคุณ
 * คอลัมน์ในชีต: id | date | type | text | amount  (amount เป็นบาท เป็นบวกเสมอ)
 */
const SHEET_NAME = 'transactions';
const HEADERS = ['id', 'date', 'type', 'text', 'amount'];

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function authorized_(token) {
  const real = PropertiesService.getScriptProperties().getProperty('TOKEN');
  return !!real && token === real;
}

// อ่านรายการทั้งหมด: GET ?action=list&token=...
function doGet(e) {
  if (!authorized_(e.parameter.token)) return json_({ error: 'unauthorized' });
  const rows = getSheet_().getDataRange().getValues().slice(1);
  return json_({
    transactions: rows.filter(r => r[0]).map(r => ({
      id: String(r[0]),
      date: r[1] instanceof Date
        ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm')
        : String(r[1]),
      type: r[2],
      text: r[3],
      amount: (r[2] === 'expense' ? -1 : 1) * Number(r[4]),
    })),
  });
}

// เพิ่ม/ลบ: POST (Content-Type: text/plain) body เป็น JSON {token, action, ...}
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (_) { return json_({ error: 'bad json' }); }
  if (!authorized_(body.token)) return json_({ error: 'unauthorized' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = getSheet_();
    if (body.action === 'add') {
      const items = Array.isArray(body.items) ? body.items : [body];
      let n = 0;
      items.forEach(t => {
        const amount = Math.round(Math.abs(Number(t.amount)) * 100) / 100;
        const text = String(t.text || '').trim().slice(0, 200);
        if (!['income', 'expense'].includes(t.type) || !text || !(amount > 0)) return;
        sh.appendRow([Utilities.getUuid(), new Date(), t.type, text, amount]);
        n++;
      });
      return json_(n ? { inserted: n } : { error: 'ข้อมูลไม่ถูกต้อง' });
    }
    if (body.action === 'delete') {
      const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0]));
      const idx = ids.indexOf(String(body.id));
      if (idx > 0) sh.deleteRow(idx + 1); // idx 0 คือหัวตาราง
      return json_({ ok: true });
    }
    return json_({ error: 'unknown action' });
  } finally {
    lock.releaseLock();
  }
}
