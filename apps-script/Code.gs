/**
 * หลังบ้านรายรับรายจ่าย: Google Apps Script ผูกกับ Google Sheet
 * แก้ TOKEN ด้านล่างเป็นรหัสผ่านของคุณ (โค้ดนี้อยู่ใน Google ของคุณเท่านั้น อย่า commit รหัสจริงลง GitHub)
 *
 * ชีต transactions: id | date | type | text(ไม่บังคับ) | amount | category(บังคับ)
 * ชีต categories  : id | type | name   (master data หมวดหมู่)
 * ชีต installments: id | name | category | monthly | months | prepaid | start_month  (แผนผ่อนชำระ)
 *   - งวดที่จ่ายแล้ว = prepaid + จำนวนรายการใน transactions ที่คอลัมน์ ref = id ของแผน
 */
const DEFAULT_TOKEN = 'ใส่รหัสผ่านของคุณตรงนี้'; // ห้ามแก้บรรทัดนี้
const TOKEN = 'ใส่รหัสผ่านของคุณตรงนี้';        // แก้บรรทัดนี้ (อย่างน้อย 8 ตัว)

const TX_SHEET = 'transactions';
const TX_HEADERS = ['id', 'date', 'type', 'text', 'amount', 'category', 'ref'];
const CAT_SHEET = 'categories';
const CAT_HEADERS = ['id', 'type', 'name'];
const INST_SHEET = 'installments';
const INST_HEADERS = ['id', 'name', 'category', 'monthly', 'months', 'prepaid', 'start_month'];
const PAWN_SHEET = 'pawns';
const PAWN_HEADERS = ['id', 'item', 'shop', 'principal', 'due', 'closed', 'redeem_amount'];
const PAWN_CATEGORY = 'ผ่อนชำระ'; // หมวดเดียวกับรายการจำนำเก่า แท็บสรุปจึงรวมยอดถูก

// กระเป๋าแยกจากบัญชีหลัก: ยอดแต่ละกระเป๋า = ผลรวม amount (บวก = ใส่, ลบ = เอาออก)
const FUND_SHEET = 'funds';
const FUND_HEADERS = ['id', 'name'];
const MOVE_SHEET = 'fund_moves';
const MOVE_HEADERS = ['id', 'fund_id', 'date', 'text', 'amount'];
const DEFAULT_FUNDS = ['กระเป๋าตังโบนัส', 'เงินเก็บสามี', 'เงินขายพระ'];

// ขายพระ: สต็อกรายรุ่น (cost = ต้นทุนเฉลี่ยต่อองค์) และประวัติการขาย
const AMULET_SHEET = 'amulets';
const AMULET_HEADERS = ['id', 'name', 'stock', 'cost', 'price'];
const SALE_SHEET = 'amulet_sales';
const SALE_HEADERS = ['id', 'item_id', 'name', 'date', 'qty', 'price', 'cost'];

const DEFAULT_CATEGORIES = [
  ...['กองกลาง', 'ค่ากิน', 'เดินทาง', 'ค่าโทรศัพท์', 'ผ่อนชำระ', 'บัตรเครดิต', 'เบิก/ยืม (รอคืน)', 'เก็บเข้าคลัง', 'อื่น ๆ'].map(n => ['expense', n]),
  ...['เงินเดือน', 'รับคืน', 'ขายของ', 'อื่น ๆ'].map(n => ['income', n]),
];

function tz_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
}

function isDay_(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
}

// 'yyyy-MM-dd' -> Date; ไม่ส่งวันที่มา = ตอนนี้
function parseDate_(s) {
  return isDay_(s) ? Utilities.parseDate(s, tz_(), 'yyyy-MM-dd') : new Date();
}

function txSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TX_SHEET);
  if (!sh) {
    sh = ss.insertSheet(TX_SHEET);
    sh.appendRow(TX_HEADERS);
    sh.setFrozenRows(1);
  } else {
    if (sh.getRange(1, 6).getValue() !== 'category') sh.getRange(1, 6).setValue('category');
    if (sh.getRange(1, 7).getValue() !== 'ref') sh.getRange(1, 7).setValue('ref'); // id แผนผ่อนที่รายการนี้จ่ายให้
  }
  return sh;
}

function instSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(INST_SHEET);
  if (!sh) {
    sh = ss.insertSheet(INST_SHEET);
    sh.appendRow(INST_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange('G:G').setNumberFormat('@'); // กัน Sheets แปลง 2026-12 เป็นวันที่
  }
  return sh;
}

// ของที่จำนำไว้: due = วันครบกำหนด, closed = วันที่ไถ่คืน (ว่าง = ยังจำนำอยู่)
function pawnSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(PAWN_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PAWN_SHEET);
    sh.appendRow(PAWN_HEADERS);
    sh.setFrozenRows(1);
  }
  if (!sh.getRange(1, 7).getValue()) sh.getRange(1, 7).setValue('redeem_amount'); // ชีตที่สร้างก่อนมีคอลัมน์ยอดไถ่
  return sh;
}

function sheet_(name, headers, seed) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    (seed || []).forEach(row => sh.appendRow(row));
  }
  return sh;
}
function fundSheet_() {
  return sheet_(FUND_SHEET, FUND_HEADERS, DEFAULT_FUNDS.map(n => [Utilities.getUuid(), n]));
}
function moveSheet_() {
  return sheet_(MOVE_SHEET, MOVE_HEADERS);
}

function amuletSheet_() {
  return sheet_(AMULET_SHEET, AMULET_HEADERS);
}
function saleSheet_() {
  return sheet_(SALE_SHEET, SALE_HEADERS);
}

function dateStr_(v) {
  if (v && typeof v.getTime === 'function') return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  return String(v || '');
}

function money_(v) {
  return Math.round(Math.abs(Number(v)) * 100) / 100;
}

function rowById_(sh, id) {
  const last = sh.getLastRow();
  const idx = last < 2 ? -1 : sh.getRange(1, 1, last, 1).getValues().map(r => String(r[0])).indexOf(String(id));
  return idx < 1 ? 0 : idx + 1;
}

function monthStr_(v) {
  if (v && typeof v.getTime === 'function') return Utilities.formatDate(v, tz_(), 'yyyy-MM');
  return String(v || '');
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

// กันข้อความที่ขึ้นต้นด้วย = + - @ กลายเป็นสูตรใน Sheets
function safe_(v, max) {
  const s = String(v || '').trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return json_({ ok: true }); // ข้อมูลทั้งหมดขอผ่าน doPost เท่านั้น รหัสผ่านจะได้ไม่ค้างอยู่ใน URL
}

function authorized_(token) {
  return TOKEN !== DEFAULT_TOKEN && TOKEN.length >= 8 && token === TOKEN;
}

function list_() {
  const txRows = txSheet_().getDataRange().getValues().slice(1);
  const catRows = catSheet_().getDataRange().getValues().slice(1);
  const tz = tz_();
  return json_({
    amulets: amuletSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
      id: String(r[0]), name: String(r[1]), stock: Number(r[2]), cost: Number(r[3]), price: Number(r[4] || 0),
    })),
    sales: saleSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
      id: String(r[0]), itemId: String(r[1]), name: String(r[2]), date: dateStr_(r[3]), qty: Number(r[4]), price: Number(r[5]), cost: Number(r[6]),
    })),
    funds: fundSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({ id: String(r[0]), name: String(r[1]) })),
    fundMoves: moveSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
      id: String(r[0]), fundId: String(r[1]), date: dateStr_(r[2]), text: String(r[3] || ''), amount: Number(r[4]),
    })),
    transactions: txRows.filter(r => r[0]).map(r => ({
      id: String(r[0]),
      date: (r[1] && typeof r[1].getTime === 'function') ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd HH:mm') : String(r[1]),
      type: r[2],
      text: r[3],
      amount: (r[2] === 'expense' ? -1 : 1) * Number(r[4]),
      category: String(r[5] || ''),
      ref: String(r[6] || ''),
    })),
    categories: catRows.filter(r => r[0]).map(r => ({ id: String(r[0]), type: r[1], name: r[2] })),
    installments: instSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
      id: String(r[0]), name: r[1], category: r[2], monthly: Number(r[3]),
      months: Number(r[4]), prepaid: Number(r[5]) || 0, startMonth: monthStr_(r[6]),
    })),
    pawns: pawnSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
      id: String(r[0]), item: String(r[1]), shop: String(r[2] || ''), principal: Number(r[3]), due: dateStr_(r[4]), closed: dateStr_(r[5]), redeemAmount: Number(r[6] || 0),
    })),
  });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (_) { return json_({ error: 'bad json' }); }
  if (!authorized_(body.token)) return json_({ error: 'unauthorized' });

  if (body.action === 'list') return list_();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    switch (body.action) {
      case 'saveAmulet': {
        const name = safe_(body.name, 100), stock = Math.floor(Number(body.stock)), cost = Math.round(Number(body.cost) * 100) / 100, price = Math.round((Number(body.price) || 0) * 100) / 100;
        if (!name || !(stock >= 0) || !(cost >= 0) || !(price >= 0)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const sh = amuletSheet_();
        if (!body.id) { sh.appendRow([Utilities.getUuid(), name, stock, cost, price]); return json_({ ok: true }); }
        const row = rowById_(sh, body.id);
        if (!row) return json_({ error: 'ไม่พบรุ่นพระ' });
        sh.getRange(row, 2, 1, 4).setValues([[name, stock, cost, price]]);
        return json_({ ok: true });
      }
      case 'receiveAmulet':
      case 'sellAmulet': {
        const sh = amuletSheet_(), row = rowById_(sh, body.id), qty = Math.floor(Number(body.qty)), price = Math.round((Number(body.price) || 0) * 100) / 100;
        if (!row) return json_({ error: 'ไม่พบรุ่นพระ' });
        if (!(qty > 0) || !(price >= 0)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const a = sh.getRange(row, 1, 1, 5).getValues()[0], stock = Number(a[2]), cost = Number(a[3]);
        if (body.action === 'receiveAmulet') {
          const unit = Number(body.cost);
          if (!(unit >= 0)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
          // ต้นทุนเฉลี่ยถ่วงน้ำหนักของของเดิมกับของที่รับเพิ่ม
          sh.getRange(row, 3, 1, 3).setValues([[stock + qty, Math.round((stock * cost + qty * unit) / (stock + qty) * 100) / 100, price || a[4]]]);
          return json_({ ok: true });
        }
        if (qty > stock) return json_({ error: 'สต็อกไม่พอ เหลือ ' + stock + ' องค์' });
        if (!isDay_(body.date)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const id = Utilities.getUuid();
        saleSheet_().appendRow([id, String(body.id), a[1], parseDate_(body.date), qty, price, cost]);
        sh.getRange(row, 3).setValue(stock - qty);
        // ใช้ id เดียวกับการขาย ยกเลิกการขายแล้วเงินในกระเป๋าถูกลบตาม
        if (body.fundId && price > 0 && rowById_(fundSheet_(), body.fundId)) moveSheet_().appendRow([id, String(body.fundId), parseDate_(body.date), 'ขาย ' + a[1], Math.round(qty * price * 100) / 100]);
        return json_({ ok: true });
      }
      case 'deleteSale': {
        const sales = saleSheet_(), row = rowById_(sales, body.id);
        if (!row) return json_({ error: 'ไม่พบรายการขาย' });
        const x = sales.getRange(row, 1, 1, 7).getValues()[0], sh = amuletSheet_(), item = rowById_(sh, x[1]);
        if (item) sh.getRange(item, 3).setValue(Number(sh.getRange(item, 3).getValue()) + Number(x[4]));
        deleteById_(sales, body.id);
        deleteById_(moveSheet_(), body.id);
        return json_({ ok: true });
      }
      case 'deleteAmulet':
        deleteById_(amuletSheet_(), body.id);
        return json_({ ok: true });
      case 'saveFund': {
        const name = safe_(body.name, 100);
        if (!name) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const sh = fundSheet_();
        if (!body.id) { sh.appendRow([Utilities.getUuid(), name]); return json_({ ok: true }); }
        const row = rowById_(sh, body.id);
        if (!row) return json_({ error: 'ไม่พบกระเป๋า' });
        sh.getRange(row, 2).setValue(name);
        return json_({ ok: true });
      }
      case 'deleteFund': {
        deleteById_(fundSheet_(), body.id);
        const sh = moveSheet_();
        const rows = sh.getDataRange().getValues();
        for (let i = rows.length - 1; i > 0; i--) if (String(rows[i][1]) === String(body.id)) sh.deleteRow(i + 1);
        return json_({ ok: true });
      }
      case 'saveMove': {
        const amount = Math.round(Number(body.amount) * 100) / 100;
        if (!amount || !isDay_(body.date) || !rowById_(fundSheet_(), body.fundId)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const sh = moveSheet_();
        const values = [String(body.fundId), parseDate_(body.date), safe_(body.text, 200), amount];
        if (!body.id) { sh.appendRow([Utilities.getUuid(), ...values]); return json_({ ok: true }); }
        const row = rowById_(sh, body.id);
        if (!row) return json_({ error: 'ไม่พบรายการ' });
        sh.getRange(row, 2, 1, 4).setValues([values]);
        return json_({ ok: true });
      }
      case 'deleteMove':
        deleteById_(moveSheet_(), body.id);
        return json_({ ok: true });
      case 'add': {
        const sh = txSheet_();
        const items = Array.isArray(body.items) ? body.items : [body];
        let n = 0;
        items.forEach(t => {
          const amount = Math.round(Math.abs(Number(t.amount)) * 100) / 100;
          const text = safe_(t.text, 200);
          const category = String(t.category || '').trim().slice(0, 100);
          if (!['income', 'expense'].includes(t.type) || !category || !(amount > 0)) return;
          sh.appendRow([Utilities.getUuid(), parseDate_(t.date), t.type, text, amount, category]);
          n++;
        });
        return json_(n ? { inserted: n } : { error: 'ข้อมูลไม่ถูกต้อง' });
      }
      case 'update': {
        const sh = txSheet_();
        const amount = Math.round(Math.abs(Number(body.amount)) * 100) / 100;
        const text = safe_(body.text, 200);
        const category = String(body.category || '').trim().slice(0, 100);
        if (!['income', 'expense'].includes(body.type) || !category || !(amount > 0)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const last = sh.getLastRow();
        const ids = last < 2 ? [] : sh.getRange(1, 1, last, 1).getValues().map(r => String(r[0]));
        const idx = ids.indexOf(String(body.id));
        if (idx < 1) return json_({ error: 'ไม่พบรายการ' });
        if (body.date) sh.getRange(idx + 1, 2).setValue(parseDate_(body.date));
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
      case 'addInstallment': {
        const v = validateInstallment_(body);
        if (!v) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const sh = instSheet_();
        sh.appendRow([Utilities.getUuid(), v.name, v.category, v.monthly, v.months, v.prepaid, v.startMonth]);
        sh.getRange(sh.getLastRow(), 7).setNumberFormat('@');
        return json_({ ok: true });
      }
      case 'updateInstallment': {
        const v = validateInstallment_(body);
        if (!v) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const sh = instSheet_();
        const last = sh.getLastRow();
        const ids = last < 2 ? [] : sh.getRange(1, 1, last, 1).getValues().map(r => String(r[0]));
        const idx = ids.indexOf(String(body.id));
        if (idx < 1) return json_({ error: 'ไม่พบแผนผ่อน' });
        sh.getRange(idx + 1, 7).setNumberFormat('@');
        sh.getRange(idx + 1, 2, 1, 6).setValues([[v.name, v.category, v.monthly, v.months, v.prepaid, v.startMonth]]);
        return json_({ ok: true });
      }
      case 'deleteInstallment':
        // รายการจ่ายที่บันทึกไปแล้วยังอยู่ครบ
        deleteById_(instSheet_(), body.id);
        return json_({ ok: true });
      case 'payInstallment': {
        const isl = instSheet_().getDataRange().getValues().slice(1).find(r => String(r[0]) === String(body.id));
        if (!isl) return json_({ error: 'ไม่พบแผนผ่อน' });
        const tx = txSheet_();
        const paidTx = tx.getDataRange().getValues().slice(1).filter(r => String(r[6]) === String(body.id)).length;
        const paid = (Number(isl[5]) || 0) + paidTx;
        const months = Number(isl[4]);
        if (paid >= months) return json_({ error: 'ผ่อนครบแล้ว' });
        tx.appendRow([Utilities.getUuid(), new Date(), 'expense', isl[1] + ' (งวด ' + (paid + 1) + '/' + months + ')', Number(isl[3]), isl[2], String(body.id)]);
        return json_({ ok: true });
      }
      case 'addPawn':
      case 'updatePawn': {
        const item = safe_(body.item, 100), shop = safe_(body.shop, 100), principal = money_(body.principal);
        if (!item || !(principal > 0) || !isDay_(body.due)) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const sh = pawnSheet_();
        if (body.action === 'addPawn') {
          sh.appendRow([Utilities.getUuid(), item, shop, principal, parseDate_(body.due), '']);
          return json_({ ok: true });
        }
        const row = rowById_(sh, body.id);
        if (!row) return json_({ error: 'ไม่พบรายการจำนำ' });
        sh.getRange(row, 2, 1, 4).setValues([[item, shop, principal, parseDate_(body.due)]]);
        return json_({ ok: true });
      }
      case 'payPawn':
      case 'redeemPawn': {
        const redeem = body.action === 'redeemPawn';
        const sh = pawnSheet_(), row = rowById_(sh, body.id), amount = money_(body.amount), principal = money_(body.principal);
        if (!row) return json_({ error: 'ไม่พบรายการจำนำ' });
        if (!(amount > 0) || !isDay_(body.date) || (!redeem && (!isDay_(body.due) || !(principal > 0)))) return json_({ error: 'ข้อมูลไม่ถูกต้อง' });
        const p = sh.getRange(row, 1, 1, 6).getValues()[0];
        if (p[5]) return json_({ error: 'ไถ่คืนไปแล้ว' });
        // ไถ่คืน: บันทึกไว้ในชีต pawns เท่านั้น ไม่สร้างรายการรายรับรายจ่าย
        if (redeem) sh.getRange(row, 6, 1, 2).setValues([[parseDate_(body.date), amount]]);
        else {
          txSheet_().appendRow([Utilities.getUuid(), parseDate_(body.date), 'expense', 'ดอกจำนำ ' + p[1], amount, PAWN_CATEGORY, String(body.id)]);
          sh.getRange(row, 4, 1, 2).setValues([[principal, parseDate_(body.due)]]);
        }
        return json_({ ok: true });
      }
      case 'deletePawn':
        deleteById_(pawnSheet_(), body.id);
        return json_({ ok: true });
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

function validateInstallment_(b) {
  const name = String(b.name || '').trim().slice(0, 100);
  const category = String(b.category || '').trim().slice(0, 100);
  const monthly = Math.round(Math.abs(Number(b.monthly)) * 100) / 100;
  const months = Math.floor(Number(b.months));
  const prepaid = Math.max(0, Math.floor(Number(b.prepaid) || 0));
  const startMonth = String(b.startMonth || '');
  if (!name || !category || !(monthly > 0) || !(months >= 1 && months <= 600) || prepaid > months || !/^\d{4}-\d{2}$/.test(startMonth)) return null;
  return { name, category, monthly, months, prepaid, startMonth };
}

function deleteById_(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return;
  const ids = sh.getRange(1, 1, last, 1).getValues().map(r => String(r[0]));
  const idx = ids.indexOf(String(id));
  if (idx > 0) sh.deleteRow(idx + 1); // idx 0 คือหัวตาราง
}
