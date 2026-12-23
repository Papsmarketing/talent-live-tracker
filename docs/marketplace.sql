-- Pesanan & produk Shopee / TikTok Shop. Jalankan sekali di Supabase SQL Editor.
-- RLS aktif tanpa policy: hanya server (service_role) yang bisa membaca atau menulis.
create table public.marketplace_shops (
  platform text not null check (platform in ('shopee','tiktok')),
  shop_id text not null,
  name text,
  cipher text,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  primary key (platform, shop_id)
);
create table public.marketplace_orders (
  platform text not null,
  shop_id text not null,
  order_id text not null,
  status text not null,
  total numeric not null,
  currency text,
  ordered_at timestamptz not null,
  items jsonb not null default '[]',
  synced_at timestamptz not null,
  primary key (platform, shop_id, order_id)
);
create table public.marketplace_products (
  platform text not null,
  shop_id text not null,
  product_id text not null,
  name text not null,
  status text,
  synced_at timestamptz not null,
  primary key (platform, shop_id, product_id)
);
alter table public.marketplace_shops enable row level security;
alter table public.marketplace_orders enable row level security;
alter table public.marketplace_products enable row level security;
revoke all on public.marketplace_shops, public.marketplace_orders, public.marketplace_products from anon, authenticated;
