-- ============================================================
-- Social Media Types (reference/master table)
-- Defines valid social media platform types with display info
-- ============================================================

create table social_media_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, -- 'youtube', 'instagram', etc. (unique: referenced by product_social_links)
  display_name text not null, -- 'YouTube', 'Instagram'
  icon_url text, -- optional icon path/URL
  domain text, -- e.g. 'youtube.com', 'instagram.com'
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Index for active types lookup
create index idx_social_media_types_active on social_media_types(is_active, sort_order);

-- Comment for documentation
comment on table social_media_types is 'Reference table for valid social media platform types';
comment on column social_media_types.name is 'Machine-readable platform name (youtube, instagram)';
comment on column social_media_types.display_name is 'Human-readable display name';
comment on column social_media_types.icon_url is 'Optional icon URL for UI display';
comment on column social_media_types.domain is 'Base domain for the platform (youtube.com, instagram.com)';
comment on column social_media_types.sort_order is 'Order for displaying in UI';
comment on column social_media_types.is_active is 'Whether this platform type is active';

-- Insert initial platform types
insert into social_media_types (name, display_name, domain, sort_order, is_active) values
  ('youtube', 'YouTube', 'youtube.com', 1, true),
  ('instagram', 'Instagram', 'instagram.com', 2, true)
on conflict (name) do nothing;

-- ---------- RLS: public can read, admin can write ----------

alter table public.social_media_types enable row level security;

drop policy if exists "public read social_media_types" on public.social_media_types;
create policy "public read social_media_types"
on public.social_media_types for select
using (true);

drop policy if exists "admin all social_media_types" on public.social_media_types;
create policy "admin all social_media_types"
on public.social_media_types for all
to authenticated
using (true)
with check (true);

-- Verify afterwards:
--   anon REST: GET /rest/v1/social_media_types → 2 rows (youtube, instagram)
--   authenticated REST: POST/PATCH/DELETE /rest/v1/social_media_types → allowed