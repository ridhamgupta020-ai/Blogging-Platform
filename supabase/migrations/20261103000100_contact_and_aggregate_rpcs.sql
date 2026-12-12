create table if not exists public.contact_messages (
  id uuid primary key default extensions.gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  email text not null check (char_length(email) <= 254),
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant insert on public.contact_messages to service_role;

create or replace function public.get_blog_engagement_counts(blog_ids uuid[])
returns table (blog_id uuid, likes bigint, comments bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select requested.id,
    coalesce(like_counts.total, 0),
    coalesce(comment_counts.total, 0)
  from unnest(blog_ids) as requested(id)
  left join (
    select l.blog_id, count(*) as total
    from public.likes l
    where l.blog_id = any(blog_ids)
    group by l.blog_id
  ) as like_counts on like_counts.blog_id = requested.id
  left join (
    select c.blog_id, count(*) as total
    from public.comments c
    where c.blog_id = any(blog_ids)
    group by c.blog_id
  ) as comment_counts on comment_counts.blog_id = requested.id;
$$;

create or replace function public.list_published_tags()
returns table (tag text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct lower(trim(tag_value))
  from public.blogs b
  cross join lateral unnest(b.tags) as tag_value
  where b.status = 'published' and trim(tag_value) <> ''
  order by lower(trim(tag_value));
$$;

create or replace function public.get_platform_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'published', (select count(*) from public.blogs where status = 'published'),
    'creators', (select count(distinct author_id) from public.blogs where status = 'published'),
    'subscribers', (select count(*) from public.newsletter_subscribers where is_active = true)
  );
$$;

revoke all on function public.get_blog_engagement_counts(uuid[]) from public, anon, authenticated;
revoke all on function public.list_published_tags() from public, anon, authenticated;
revoke all on function public.get_platform_stats() from public, anon, authenticated;
grant execute on function public.get_blog_engagement_counts(uuid[]) to service_role;
grant execute on function public.list_published_tags() to service_role;
grant execute on function public.get_platform_stats() to service_role;
