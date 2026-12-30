-- ร้านขายพระ: วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run (รันซ้ำได้)

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);
-- ใครเข้าร้านไหนได้ (สมัครสมาชิกเองได้ก็ยังไม่เห็นข้อมูล จนกว่าจะถูกเพิ่มในตารางนี้)
create table if not exists public.shop_members (
  shop_id uuid not null references public.shops on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (shop_id, user_id)
);
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  name text not null check (name <> ''),
  stock integer not null default 0 check (stock >= 0),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  price numeric(12,2) not null default 0 check (price >= 0),
  photo text,
  created_at timestamptz not null default now()
);
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  item_id uuid references public.items on delete set null,
  name text not null,
  day date not null,
  qty integer not null check (qty > 0),
  price numeric(12,2) not null check (price >= 0),
  cost numeric(12,2) not null,
  sold_by text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);

alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.items enable row level security;
alter table public.sales enable row level security;

revoke all on public.shops, public.shop_members, public.items, public.sales from anon, authenticated;
grant select on public.shops, public.shop_members to authenticated;
grant select, insert, update, delete on public.items, public.sales to authenticated;

drop policy if exists own_membership on public.shop_members;
create policy own_membership on public.shop_members for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists member_shops on public.shops;
create policy member_shops on public.shops for select to authenticated
  using (id in (select shop_id from public.shop_members where user_id = (select auth.uid())));
drop policy if exists member_items on public.items;
create policy member_items on public.items for all to authenticated
  using (shop_id in (select shop_id from public.shop_members where user_id = (select auth.uid())))
  with check (shop_id in (select shop_id from public.shop_members where user_id = (select auth.uid())));
drop policy if exists member_sales on public.sales;
create policy member_sales on public.sales for all to authenticated
  using (shop_id in (select shop_id from public.shop_members where user_id = (select auth.uid())))
  with check (shop_id in (select shop_id from public.shop_members where user_id = (select auth.uid())));

-- รับเพิ่ม: คิดต้นทุนเฉลี่ยใหม่
create or replace function public.receive_item(p_item uuid, p_qty integer, p_cost numeric, p_price numeric)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_qty <= 0 or p_cost < 0 then raise exception 'ข้อมูลไม่ถูกต้อง'; end if;
  update public.items set cost = round((stock * cost + p_qty * p_cost) / (stock + p_qty), 2), stock = stock + p_qty,
    price = case when p_price > 0 then p_price else price end where id = p_item;
  if not found then raise exception 'ไม่พบรุ่นพระ'; end if;
end $$;

-- ขาย: ตัดสต็อกและบันทึกการขายพร้อมกัน สองคนกดพร้อมกันก็ไม่ขายเกินสต็อก
create or replace function public.sell_item(p_item uuid, p_qty integer, p_price numeric, p_day date)
returns void language plpgsql security invoker set search_path = '' as $$
declare i public.items;
begin
  select * into i from public.items where id = p_item for update;
  if not found then raise exception 'ไม่พบรุ่นพระ'; end if;
  if p_qty <= 0 or p_price < 0 then raise exception 'ข้อมูลไม่ถูกต้อง'; end if;
  if p_qty > i.stock then raise exception 'สต็อกไม่พอ เหลือ % องค์', i.stock; end if;
  update public.items set stock = stock - p_qty where id = p_item;
  insert into public.sales (shop_id, item_id, name, day, qty, price, cost) values (i.shop_id, i.id, i.name, p_day, p_qty, p_price, i.cost);
end $$;

-- ยกเลิกการขาย: คืนสต็อก
create or replace function public.cancel_sale(p_sale uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare s public.sales;
begin
  delete from public.sales where id = p_sale returning * into s;
  if not found then raise exception 'ไม่พบรายการขาย'; end if;
  update public.items set stock = stock + s.qty where id = s.item_id;
end $$;

revoke all on function public.receive_item(uuid, integer, numeric, numeric), public.sell_item(uuid, integer, numeric, date), public.cancel_sale(uuid) from public, anon;
grant execute on function public.receive_item(uuid, integer, numeric, numeric), public.sell_item(uuid, integer, numeric, date), public.cancel_sale(uuid) to authenticated;

-- ที่เก็บรูปพระ (ส่วนตัว) โฟลเดอร์ชั้นแรกคือรหัสร้าน
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists member_photos on storage.objects;
create policy member_photos on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] in (select shop_id::text from public.shop_members where user_id = (select auth.uid())))
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] in (select shop_id::text from public.shop_members where user_id = (select auth.uid())));

insert into public.shops (name) values ('ร้านขายพระ') on conflict (name) do nothing;
