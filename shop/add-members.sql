-- รันหลังสร้างผู้ใช้ใน Authentication > Users แล้ว: แก้อีเมลสองบรรทัดนี้ก่อน
insert into public.shop_members (shop_id, user_id)
select s.id, u.id from public.shops s, auth.users u
where s.name = 'ร้านขายพระ' and u.email in (
  'อีเมลของคุณ',
  'อีเมลของอ้วน'
) on conflict do nothing;

-- ต้องได้ 2 แถว
select u.email from public.shop_members m join auth.users u on u.id = m.user_id;
