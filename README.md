# บันทึกรายรับ-รายจ่าย

หน้าเว็บสแตติก (`index.html`) + Google Sheets เป็นฐานข้อมูล ผ่าน Google Apps Script (`apps-script/Code.gs`)

## ตั้งค่า Google Sheets (ทำครั้งเดียว)
1. สร้าง Google Sheet ใหม่ > เมนู **ส่วนขยาย > Apps Script**
2. ลบโค้ดเดิม แล้ววางเนื้อหาจาก `apps-script/Code.gs`
3. แก้บรรทัดแรก `const TOKEN = '...'` ใน Code.gs เป็นรหัสผ่านที่คุณตั้งเอง (ตัวอังกฤษ/ตัวเลข) **อย่า commit รหัสจริงลง GitHub**
4. กด **Deploy > New deployment > ประเภท Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - กด Deploy แล้วอนุญาตสิทธิ์ แล้วคัดลอก **Web app URL**
5. เปิด `index.html` แก้ `SCRIPT_URL` ให้เป็น URL ที่คัดลอกมา

## Deploy บน Vercel
1. push โค้ดขึ้น GitHub (ทำแล้ว)
2. vercel.com > Add New > Project > เลือก repo นี้ > Deploy (ไม่ต้องตั้ง build command)
3. เปิดเว็บครั้งแรก ใส่ TOKEN เดียวกับข้อ 3 ด้านบน (เบราว์เซอร์จะจำไว้)

หากแก้ `Code.gs` ภายหลัง ต้อง Deploy > Manage deployments > Edit > New version

## Master data หมวดหมู่
ชีต `categories` (id | type | name) ถูกสร้างอัตโนมัติพร้อมหมวดเริ่มต้น เพิ่ม/ลบได้ในหน้าเว็บที่ "จัดการหมวดหมู่"
รายการเก่าไม่หายเมื่อลบหมวด (เก็บชื่อหมวดไว้ในรายการ) และคอลัมน์ `category` ของชีต `transactions` ถูกเพิ่มให้อัตโนมัติ

## ผ่อนชำระ
ชีต `installments` (id | name | category | monthly | months | prepaid | start_month) เก็บแผนผ่อน
กด "จ่ายงวดที่ N" ในหน้าเว็บ ระบบจะบันทึกเป็นรายจ่ายใน `transactions` (คอลัมน์ `ref` = id ของแผน) ยอดค้างคำนวณจาก
`prepaid` + จำนวนรายการที่ `ref` ตรงกับแผน ถ้าลบรายการจ่ายผิด ยอดค้างจะย้อนกลับเอง

## กระเป๋าเงิน (`/wallet/`)
`wallet/index.html` คัดลอกมาจาก repo `itgroupdof/expend-field` แก้ที่ต้นทางแล้วคัดลอกมาทับ
มีสองบัญชี ฉัน / สามี ใช้ Google Sheet, Web app URL และรหัสผ่านคนละชุด กรอกในหน้าเว็บครั้งแรก ไม่เก็บในโค้ด

ใน repo นี้ บัญชี "ฉัน" ใช้หน้าแรก (`index.html`) ส่วน `/wallet/` ใช้สำหรับสามี ถ้าคัดลอก `wallet/index.html` มาทับใหม่ ต้องคงส่วนที่พากลับหน้าแรกไว้
