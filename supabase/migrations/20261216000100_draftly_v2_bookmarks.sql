-- Draftly 2.0: private article bookmarks.
-- Additive only; no existing rows or relationships are changed.

create table if not exists public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  blog_id uuid not null references public.blogs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blog_id)
);

create index if not exists bookmarks_user_created_idx
  on public.bookmarks (user_id, created_at desc);
create index if not exists bookmarks_blog_idx
  on public.bookmarks (blog_id);

alter table public.bookmarks enable row level security;
revoke all on public.bookmarks from anon, authenticated;
grant select, insert, delete on public.bookmarks to authenticated;

drop policy if exists "Users read their own bookmarks" on public.bookmarks;
create policy "Users read their own bookmarks" on public.bookmarks
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "Users save published articles" on public.bookmarks;
create policy "Users save published articles" on public.bookmarks
  for insert to authenticated with check (
    auth.uid() = user_id and exists (
      select 1 from public.blogs b
      where b.id = blog_id and b.status = 'published'
    )
  );

drop policy if exists "Users remove their own bookmarks" on public.bookmarks;
create policy "Users remove their own bookmarks" on public.bookmarks
  for delete to authenticated using (auth.uid() = user_id);
