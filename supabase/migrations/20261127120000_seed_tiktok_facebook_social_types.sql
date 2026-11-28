-- ============================================================
-- Seed TikTok & Facebook platform types
-- product_social_links.social_media is a FK to social_media_types(name),
-- so the product form can only store these platforms once the master
-- rows exist. Both are embeddable for single videos (lib/social-embed.ts);
-- profiles/channels stay plain links.
-- ============================================================

insert into social_media_types (name, display_name, domain, sort_order, is_active) values
  ('tiktok', 'TikTok', 'tiktok.com', 3, true),
  ('facebook', 'Facebook', 'facebook.com', 4, true)
on conflict (name) do nothing;

-- Verify afterwards:
--   supabase db query --linked "select name, display_name, sort_order from social_media_types order by sort_order"
--   → youtube, instagram, tiktok, facebook
