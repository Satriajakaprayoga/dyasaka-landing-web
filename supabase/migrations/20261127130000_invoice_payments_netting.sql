-- ============================================================
-- Invoice payments, netted and booking-aware.
--
-- Two corrections over 20261101100000_invoice_multi.sql:
--
-- 1) "Paid" is the NET of the ledger, not the sum of `in` rows. A
--    reversal is an `out` row carrying the same invoice_id, so summing
--    only `in` left a refunded payment looking settled forever.
--
-- 2) A `final` invoice bills the whole event, so every invoice-linked
--    payment of that booking counts against it — the deposit paid on the
--    separate DP invoice included. Without this the customer's final
--    invoice showed the full amount due again after paying the DP.
--    A `dp` invoice still only sees its own payments.
--
-- The stored `status` stays the source for lifecycle, but the API keeps it
-- in sync with these figures on every payment / reversal.
-- ============================================================

create or replace function public.get_invoice_by_token(p_token text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when i.status in ('issued', 'paid') then
      json_build_object(
        'replaced', false,
        'invoice', to_jsonb(i) - 'access_token'
          || jsonb_build_object(
            'amount_paid', pay.paid,
            'balance_due', greatest(i.total - pay.paid, 0)
          ),
        'items', coalesce((
          select json_agg(to_jsonb(ii) order by ii.sort_order, ii.id)
          from public.invoice_items ii
          where ii.invoice_id = i.id
        ), '[]'::json),
        'booking', json_build_object(
          'customer_name', coalesce(i.customer_name_snapshot, b.customer_name),
          'phone', coalesce(i.phone_snapshot, b.phone),
          'event_date', coalesce(i.event_date_snapshot, b.event_date),
          'event_address', coalesce(i.event_address_snapshot, b.event_address),
          'theme', b.theme
        )
      )
    when i.status = 'void' then
      json_build_object(
        'replaced', true,
        'invoice_number', i.invoice_number,
        'current_token', cur.access_token
      )
    else null
  end
  from public.invoices i
  join public.bookings b on b.id = i.booking_id
  left join lateral (
    select case
      -- Final invoice: net payments of the whole booking (invoice-linked
      -- rows only, so a manual ledger row without an invoice is ignored).
      when i.invoice_type = 'final' then (
        select coalesce(sum(case
          when t.direction = 'in' then t.amount
          else -t.amount
        end), 0)
        from public.transactions t
        where t.booking_id = i.booking_id
          and t.invoice_id is not null
      )
      -- Deposit invoice: only the money recorded against it.
      else (
        select coalesce(sum(case
          when t.direction = 'in' then t.amount
          else -t.amount
        end), 0)
        from public.transactions t
        where t.invoice_id = i.id
      )
    end as paid
  ) pay on true
  left join lateral (
    select c.access_token
    from public.invoices c
    where c.booking_id = i.booking_id
      and c.invoice_type = i.invoice_type
      and c.status <> 'void'
    order by c.created_at desc
    limit 1
  ) cur on i.status = 'void'
  where i.access_token = p_token
    and i.status in ('issued', 'paid', 'void');
$$;

-- create or replace keeps ACLs; re-asserting keeps the file idempotent.
revoke all on function public.get_invoice_by_token(text) from public;
revoke all on function public.get_invoice_by_token(text) from anon;
revoke all on function public.get_invoice_by_token(text) from authenticated;
grant execute on function public.get_invoice_by_token(text) to anon;
grant execute on function public.get_invoice_by_token(text) to authenticated;

-- Verify afterwards:
--   * DP invoice with a 500k payment, then a final invoice totalling the
--     full event (1.5jt): the final token must return amount_paid 500000
--     and balance_due 1000000.
--   * Reverse that 500k payment in Buku Kas: the DP invoice must fall back
--     to balance_due 500000 (status issued), and the final invoice must
--     show balance_due 1500000.
