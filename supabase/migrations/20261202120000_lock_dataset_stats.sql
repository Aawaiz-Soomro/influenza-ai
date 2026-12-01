-- Keep Instagram-dataset numbers as they are when a creator edits their own profile.
--
-- Followers, engagement and the related counts feed the AI ranking. For profiles that came from the dataset they must
-- not be changed from the app. A dataset profile already has follower numbers and was imported: it has a post count,
-- or it was created by the import that finished on 30 Nov 2026. Creators who signed up fresh still set their own.
--
-- The trigger does not reject the update (the old edit page always sends these fields, and rejecting would stop
-- creators saving their bio or photo). It quietly keeps the stored values and lets the rest of the update through.
-- Only requests made with a user's login (roles anon / authenticated) are affected; the service key (AI backend,
-- admin jobs, imports) and direct database sessions can still change the numbers.

create or replace function public.keep_dataset_stats()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  req_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', '');
begin
  if req_role in ('anon', 'authenticated')
     and coalesce(old.follower_count, 0) > 0
     and (old.post_count is not null or old.created_at < timestamptz '2026-12-01 00:00:00+00') then
    new.follower_count  := old.follower_count;
    new.engagement_rate := old.engagement_rate;
    new.post_count      := old.post_count;
    new.following_count := old.following_count;
    new.follower_tier   := old.follower_tier;
    new.created_at      := old.created_at; -- part of the dataset check, so it can't be moved either
  end if;
  return new;
end;
$$;

drop trigger if exists keep_dataset_stats on public.influencers;
create trigger keep_dataset_stats
  before update on public.influencers
  for each row execute function public.keep_dataset_stats();

comment on function public.keep_dataset_stats() is
  'Creators cannot change Instagram-dataset followers/engagement (they feed the AI ranking); the service key can.';
