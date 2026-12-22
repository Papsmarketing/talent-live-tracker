-- Paket soal: talent memilih paket per hari, satu paket hanya untuk satu talent per hari.
-- Jalankan sekali di Supabase SQL Editor.

create table if not exists question_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists package_picks (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references question_packages(id) on delete cascade,
  talent_id uuid not null references talents(id) on delete cascade,
  pick_date date not null,
  created_at timestamptz not null default now(),
  unique (package_id, pick_date),   -- anti tabrakan: paket yang sama tidak bisa diambil dua talent di hari yang sama
  unique (talent_id, pick_date)     -- satu paket per talent per hari (mengganti = hapus lalu pilih lagi)
);

alter table question_packages enable row level security;
alter table package_picks enable row level security;

create policy "paket: semua login boleh baca" on question_packages
  for select to authenticated using (true);
create policy "paket: admin kelola" on question_packages
  for all to authenticated
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));

create policy "pilihan: semua login boleh baca" on package_picks
  for select to authenticated using (true);
create policy "pilihan: talent pilih untuk dirinya" on package_picks
  for insert to authenticated
  with check (talent_id = (select p.talent_id from profiles p where p.id = auth.uid()));
create policy "pilihan: talent hapus miliknya, admin hapus semua" on package_picks
  for delete to authenticated
  using (
    talent_id = (select p.talent_id from profiles p where p.id = auth.uid())
    or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
  );
