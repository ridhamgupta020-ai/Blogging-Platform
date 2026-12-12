do $$
declare
  table_name text;
  required_tables text[] := array[
    'contact_messages', 'membership_plans', 'membership_features', 'plan_features',
    'user_memberships', 'payment_transactions', 'payment_webhook_events',
    'membership_audit_logs', 'legacy_imports', 'sqlite_migration_records'
  ];
begin
  foreach table_name in array required_tables loop
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = table_name and c.relrowsecurity
    ) then
      raise exception 'RLS is not enabled on public.%', table_name;
    end if;
  end loop;

  if has_table_privilege('anon', 'public.blogs', 'INSERT')
     or has_table_privilege('anon', 'public.blogs', 'UPDATE')
     or has_table_privilege('anon', 'public.blogs', 'DELETE')
     or has_table_privilege('authenticated', 'public.blogs', 'INSERT')
     or has_table_privilege('authenticated', 'public.blogs', 'UPDATE')
     or has_table_privilege('authenticated', 'public.blogs', 'DELETE') then
    raise exception 'Client roles must not write article rows directly';
  end if;
  if not has_table_privilege('service_role', 'public.blogs', 'INSERT')
     or not has_table_privilege('service_role', 'public.blogs', 'UPDATE')
     or not has_table_privilege('service_role', 'public.blogs', 'DELETE') then
    raise exception 'Backend article write grants are missing';
  end if;
  if has_table_privilege('anon', 'public.contact_messages', 'SELECT')
     or has_table_privilege('authenticated', 'public.contact_messages', 'SELECT')
     or has_table_privilege('anon', 'public.payment_transactions', 'SELECT')
     or has_table_privilege('authenticated', 'public.payment_transactions', 'SELECT') then
    raise exception 'Sensitive records are readable by client roles';
  end if;
  if not has_table_privilege('service_role', 'public.sqlite_migration_records', 'INSERT')
     or has_table_privilege('authenticated', 'public.sqlite_migration_records', 'SELECT') then
    raise exception 'Migration provenance grants are unsafe';
  end if;

  if not exists (
    select 1 from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and t.relname = 'payment_transactions' and c.contype = 'f'
  ) then
    raise exception 'Payment transaction ownership foreign key is missing';
  end if;
  if not exists (
    select 1 from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and t.relname = 'payment_webhook_events' and c.contype = 'u'
  ) then
    raise exception 'Webhook event idempotency constraint is missing';
  end if;
end
$$;

insert into auth.users (id, email, raw_user_meta_data)
values (
  '00000000-0000-4000-8000-000000000001',
  'migration-check@example.invalid',
  '{"full_name":"Migration Check"}'::jsonb
)
on conflict (id) do nothing;

insert into public.blogs (id, author_id, title, slug, content, status, published_at)
values
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Published check', 'published-check', '', 'published', now()),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'Draft check', 'draft-check', '', 'draft', null)
on conflict (id) do nothing;

set role anon;
do $$
begin
  if (select count(*) from public.blogs) <> 1 then
    raise exception 'Anonymous readers can see unpublished articles or cannot see published articles';
  end if;
end
$$;
reset role;

set request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
set role authenticated;
do $$
begin
  if (select count(*) from public.blogs) <> 2 then
    raise exception 'Authors cannot read their own drafts';
  end if;
end
$$;
reset role;
reset request.jwt.claim.sub;

do $$
begin
  begin
    insert into public.payment_transactions (user_id, plan_id, order_id, amount)
    values (
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000099',
      'invalid-plan-check',
      1
    );
    raise exception 'Invalid payment plan reference was accepted';
  exception when foreign_key_violation then
    null;
  end;
end
$$;
