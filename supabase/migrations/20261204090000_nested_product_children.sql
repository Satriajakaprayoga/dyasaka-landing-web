-- ============================================================
-- Nested package contents and checklist templates.
--
-- Both tables gain one optional self-reference so a row can become a
-- sub-item of another row in the same package. Nesting is one level
-- deep (parent -> child); it is organisational only:
--   * product_items children are still real package items, so booking
--     seeding and cost calculation keep reading every row as before.
--   * product_checklist_templates children are still copied into the
--     booking checklist by generate_booking_checklist() as before;
--     no checklist_items change is needed.
--
-- ON DELETE CASCADE matches the existing package behaviour: deleting
-- a parent removes its sub-items instead of leaving them orphaned.
-- The API additionally rejects a parent from another product (or, for
-- templates, another phase), which a plain FK cannot express.
--
-- Run manually: supabase db execute / SQL editor / psql.
-- ============================================================

alter table public.product_items
  add column if not exists parent_id uuid
    references public.product_items(id) on delete cascade;

create index if not exists idx_product_items_parent
  on public.product_items(parent_id);

comment on column public.product_items.parent_id is
  'Optional parent package row. One level deep; the parent must belong to the same product.';

alter table public.product_checklist_templates
  add column if not exists parent_id uuid
    references public.product_checklist_templates(id) on delete cascade;

create index if not exists idx_product_checklist_templates_parent
  on public.product_checklist_templates(parent_id);

comment on column public.product_checklist_templates.parent_id is
  'Optional parent template row. One level deep; the parent must belong to the same product and phase.';

-- Verify afterwards:
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public'
--      and table_name in ('product_items', 'product_checklist_templates')
--      and column_name = 'parent_id';
--   -- → uuid, YES on both.
--
--   -- deleting a parent must delete its children
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--    where conrelid = 'public.product_items'::regclass
--      and conname like '%parent_id%';
--   -- → FOREIGN KEY (parent_id) REFERENCES product_items(id) ON DELETE CASCADE
