-- Data rekening talent. Jalankan sekali di Supabase SQL Editor.
-- Tabel terpisah supaya nomor rekening hanya bisa dibaca admin dan pemiliknya.
create table if not exists talent_bank (
  talent_id uuid primary key references talents(id) on delete cascade,
  bank_name text,
  account_number text,
  account_holder text,
  updated_at timestamptz not null default now()
);

alter table talent_bank enable row level security;

create policy "rekening: talent baca miliknya, admin semua" on talent_bank
  for select to authenticated
  using (
    talent_id = (select p.talent_id from profiles p where p.id = auth.uid())
    or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "rekening: admin kelola" on talent_bank
  for all to authenticated
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));
