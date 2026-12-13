-- Daily EUR rate and gold price (P15 R15.13), fetched inside the database so no key or
-- password is stored anywhere else.
--   EUR -> IDR: European Central Bank reference rate via api.frankfurter.dev (no key).
--   Gold: world spot price in USD per troy ounce via api.gold-api.com (no key), converted to
--         rupiah per gram with the same day's ECB USD rate. This is the world market price, not
--         the Antam shop price, which is usually several percent higher.
-- Sanity bounds reject a broken answer; a failed day keeps the last good values.

alter table settings add column if not exists rates_updated_at timestamptz;
alter table settings add column if not exists rates_status text;

-- Automatic rate updates are not news: keep them out of the activity feed.
create or replace function log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  label text := coalesce(rec ->> 'title', rec ->> 'name', rec ->> 'label', rec ->> 'purpose', rec ->> 'question');
  act text := lower(tg_op);
  diff jsonb;
begin
  if tg_table_name = 'settings' and auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(key, jsonb_build_object('old', to_jsonb(old) -> key, 'new', value))
      into diff
      from jsonb_each(to_jsonb(new))
     where to_jsonb(old) -> key is distinct from value and key not in ('updated_at', 'updated_by');
    if diff is null then return new; end if;
    if (diff ? 'status') and (rec ->> 'status') = 'kelar' then act := 'complete'; end if;
  elsif tg_op = 'DELETE' then
    diff := rec;
  end if;
  insert into activity_log (actor, action, entity_type, entity_id, entity_label, changes)
  -- settings is a single row with id 1, not a uuid: log it under a fixed placeholder id.
  values (auth.uid(), act, tg_table_name,
          case when tg_table_name = 'settings' then '00000000-0000-0000-0000-000000000000'::uuid else (rec ->> 'id')::uuid end,
          label, diff);
  return coalesce(new, old);
end $$;

do $outer$
begin
  -- Supabase has these extensions; the in-memory check (db:check) does not, so it skips this part.
  if not exists (select 1 from pg_available_extensions where name = 'http')
     or not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'http or pg_cron not available: daily rates not scheduled';
    return;
  end if;

  create extension if not exists http with schema extensions;
  create extension if not exists pg_cron;

  execute $fn$
    create or replace function public.refresh_rates() returns text
    language plpgsql security definer set search_path = public, extensions as $body$
    declare
      fx extensions.http_response;
      gold extensions.http_response;
      fxj jsonb; goldj jsonb;
      eur_idr numeric; usd_per_eur numeric; usd_oz numeric; per_gram bigint;
      msg text := '';
    begin
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '20');
      fx := extensions.http_get('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=IDR,USD');
      if fx.status = 200 then
        fxj := fx.content::jsonb;
        eur_idr := (fxj -> 'rates' ->> 'IDR')::numeric;
        usd_per_eur := (fxj -> 'rates' ->> 'USD')::numeric;
        if eur_idr between 10000 and 40000 then
          update settings set eur_idr_rate = round(eur_idr, 2), eur_rate_date = (fxj ->> 'date')::date where id = 1;
          msg := msg || 'eur ok; ';
        else msg := msg || 'eur out of range; '; end if;
      else msg := msg || 'eur http ' || fx.status || '; '; end if;

      gold := extensions.http_get('https://api.gold-api.com/price/XAU');
      if gold.status = 200 and eur_idr is not null and usd_per_eur > 0 then
        goldj := gold.content::jsonb;
        usd_oz := (goldj ->> 'price')::numeric;
        per_gram := round(usd_oz / 31.1034768 * (eur_idr / usd_per_eur));
        if per_gram between 500000 and 10000000 then
          update settings set gold_price_per_gram = per_gram, gold_price_date = current_date where id = 1;
          msg := msg || 'gold ok';
        else msg := msg || 'gold out of range'; end if;
      else msg := msg || 'gold http ' || coalesce(gold.status::text, '?'); end if;

      update settings set rates_updated_at = now(), rates_status = msg where id = 1;
      return msg;
    exception when others then
      update settings set rates_status = 'failed: ' || sqlerrm where id = 1;
      return 'failed: ' || sqlerrm;
    end $body$;
  $fn$;

  revoke all on function public.refresh_rates() from public, anon, authenticated;

  -- Daily at 15:30 UTC, after the ECB publishes (about 16:00 CET).
  if exists (select 1 from cron.job where jobname = 'refresh-rates') then
    perform cron.unschedule('refresh-rates');
  end if;
  perform cron.schedule('refresh-rates', '30 15 * * *', 'select public.refresh_rates()');
end
$outer$;
