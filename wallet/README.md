# กระเป๋าเงิน

ระบบรายรับ-รายจ่ายแยกชุด: หน้าเว็บ `index.html` + Google Sheet ผ่าน `apps-script/Code.gs`
โฟลเดอร์นี้จบในตัว ย้ายไป repo อื่นได้ทั้งก้อน

**ห้าม commit ข้อมูลการเงินจริง รหัสผ่าน หรือ Web app URL** ทั้งหมดอยู่ใน Google Sheet และในเบราว์เซอร์เท่านั้น

## เชื่อมต่อครั้งแรก
1. เปิด Google Sheet ฐานข้อมูล > **ส่วนขยาย > Apps Script** ลบโค้ดเดิม แล้ววาง `apps-script/Code.gs`
2. แก้บรรทัด `const TOKEN` เป็นรหัสผ่านที่ตั้งเอง อย่างน้อย 8 ตัว (อย่าแก้ `DEFAULT_TOKEN`)
3. **Deploy > New deployment > Web app** ตั้ง Execute as: **Me**, Who has access: **Anyone** แล้วคัดลอก URL
4. เปิดหน้าเว็บ ใส่ URL กับรหัสผ่าน เครื่องนั้นจะจำไว้

แก้ `Code.gs` ภายหลังต้อง Deploy > Manage deployments > Edit > New version

ลองหน้าตาด้วยข้อมูลสมมติ: เปิด `index.html?demo`

## ชีตที่ใช้
| ชีต | คอลัมน์ |
|---|---|
| `transactions` | id, date, type, text, amount, category, ref (ระบบไม่แตะคอลัมน์ถัดไป) |
| `categories` | id, type, name |
| `installments` | id, name, category, monthly, months, prepaid, start_month |

- หมวด `ปรับยอด` นับในเงินคงเหลือ แต่ไม่นับเป็นรายรับหรือรายจ่าย
- หน้าภาพรวมใช้หมวด `เบิก/ยืม (รอคืน)`, `รับคืน`, `เก็บเข้าคลัง` จึงลบจากหน้าเว็บไม่ได้
