-- Article writes go through the backend so its content sanitizer cannot be bypassed.
revoke insert, update, delete on table public.blogs from anon, authenticated;
grant insert, update, delete on table public.blogs to service_role;
