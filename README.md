# บันทึกรายรับ-รายจ่าย

หน้าเว็บสแตติก (`index.html`) + Google Sheets เป็นฐานข้อมูล ผ่าน Google Apps Script (`apps-script/Code.gs`)

## ตั้งค่า Google Sheets (ทำครั้งเดียว)
1. สร้าง Google Sheet ใหม่ > เมนู **ส่วนขยาย > Apps Script**
2. ลบโค้ดเดิม แล้ววางเนื้อหาจาก `apps-script/Code.gs`
3. ไปที่ **Project Settings (รูปเฟือง) > Script properties > Add** ชื่อ `TOKEN` ค่า = รหัสผ่านยาว ๆ ที่คุณตั้งเอง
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
