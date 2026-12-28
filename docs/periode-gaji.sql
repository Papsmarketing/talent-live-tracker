-- Periode pembayaran gaji + persetujuan absensi oleh talent.
-- Jalankan sekali di Supabase SQL Editor.

create table if not exists pay_periods (
  id uuid primary key default gen_random_uuid(),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  pay_date date,
  wa_konfirmasi text not null,          -- nomor WhatsApp tujuan konfirmasi (format 62...)
  created_at timestamptz not null default now()
);

create table if not exists pay_reviews (
  period_id uuid not null references pay_periods(id) on delete cascade,
  talent_id uuid not null references talents(id) on delete cascade,
  amount numeric not null,              -- nilai saat disetujui, untuk mendeteksi perubahan data
  hours numeric not null,
  approved_at timestamptz not null default now(),
  primary key (period_id, talent_id)
);

alter table pay_periods enable row level security;
alter table pay_reviews enable row level security;

create policy "periode: semua login boleh baca" on pay_periods
  for select to authenticated using (true);
create policy "periode: admin kelola" on pay_periods
  for all to authenticated
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));

create policy "persetujuan: talent baca miliknya, admin semua" on pay_reviews
  for select to authenticated
  using (
    talent_id = (select p.talent_id from profiles p where p.id = auth.uid())
    or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "persetujuan: talent setujui miliknya" on pay_reviews
  for insert to authenticated
  with check (talent_id = (select p.talent_id from profiles p where p.id = auth.uid()));
create policy "persetujuan: talent setujui ulang miliknya" on pay_reviews
  for update to authenticated
  using (talent_id = (select p.talent_id from profiles p where p.id = auth.uid()))
  with check (talent_id = (select p.talent_id from profiles p where p.id = auth.uid()));
