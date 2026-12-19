-- Browser tab icon (favicon) override for the company profile.
-- Null means the app uses the default wayang icon.
alter table public.company_profile
  add column if not exists favicon_url text;
