-- Review and reputation system (FYP-2 deliverable: "post-collaboration ratings, aggregated score, feeds future ranking")
--
-- Rules:
--   * only the brand of a COMPLETED booking can review it, and only once per booking (it can edit its review later)
--   * rating 1-5 stars plus an optional comment
--   * the influencer may post one public reply to each review
--   * every influencer carries rating_avg and rating_count, kept up to date by a trigger, so the directory,
--     profiles and the business-aware re-ranking can sort or filter by reputation without extra queries
-- Reviews are readable by signed-in users (they are the platform's public reputation).
-- All writes go through checked SECURITY DEFINER functions; there are no direct INSERT/UPDATE policies.
-- Depends on 20261129120000_booking_workflow.sql (bookings.status = 'completed').

begin;

-- 1. Table
create table if not exists public.reviews (
  id                uuid primary key default gen_random_uuid(),
  booking_id        uuid not null unique references public.bookings(id) on delete cascade,
  brand_id          uuid not null references auth.users(id) on delete cascade,
  influencer_id     uuid not null references public.influencers(id) on delete cascade,
  rating            smallint not null check (rating between 1 and 5),
  comment           text check (comment is null or char_length(comment) <= 2000),
  influencer_reply  text check (influencer_reply is null or char_length(influencer_reply) <= 1000),
  replied_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists reviews_influencer_id_idx on public.reviews (influencer_id, created_at desc);
create index if not exists reviews_brand_id_idx on public.reviews (brand_id);

alter table public.reviews enable row level security;

drop policy if exists "Signed-in users read reviews" on public.reviews;
create policy "Signed-in users read reviews" on public.reviews
  for select to authenticated
  using (true);

-- 2. Aggregated reputation on the influencer row
alter table public.influencers
  add column if not exists rating_avg   numeric(3, 2),
  add column if not exists rating_count integer not null default 0;

create or replace function public._refresh_influencer_rating(p_influencer_id uuid)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.influencers i
     set rating_count = s.n,
         rating_avg   = s.avg
    from (select count(*)::int as n, round(avg(rating)::numeric, 2) as avg
            from public.reviews where influencer_id = p_influencer_id) s
   where i.id = p_influencer_id;
$$;

create or replace function public._reviews_after_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public._refresh_influencer_rating(new.influencer_id);
  end if;
  if tg_op in ('UPDATE', 'DELETE') and (tg_op = 'DELETE' or old.influencer_id <> new.influencer_id) then
    perform public._refresh_influencer_rating(old.influencer_id);
  end if;
  return null;
end;
$$;

drop trigger if exists reviews_refresh_rating on public.reviews;
create trigger reviews_refresh_rating
  after insert or update of rating, influencer_id or delete on public.reviews
  for each row execute function public._reviews_after_change();

-- 3. Brand writes (or edits) the review for a completed booking. Returns the review id.
create or replace function public.submit_review(p_booking_id uuid, p_rating integer, p_comment text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  b public.bookings%rowtype;
  v_id uuid;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  select * into b from public.bookings where id = p_booking_id;
  if not found or b.brand_id is distinct from auth.uid() then
    raise exception 'Booking not found';
  end if;
  if b.status <> 'completed' then
    raise exception 'You can review a creator once the booking is completed';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5 stars';
  end if;

  insert into public.reviews (booking_id, brand_id, influencer_id, rating, comment)
  values (b.id, b.brand_id, b.influencer_id, p_rating, v_comment)
  on conflict (booking_id) do update
    set rating = excluded.rating, comment = excluded.comment, updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

-- 4. Influencer posts (or edits) a public reply to a review of their work
create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  rv public.reviews%rowtype;
begin
  select * into rv from public.reviews where id = p_review_id;
  if not found or not exists (select 1 from public.influencers i where i.id = rv.influencer_id and i.user_id = auth.uid()) then
    raise exception 'Review not found';
  end if;
  update public.reviews
     set influencer_reply = nullif(btrim(coalesce(p_reply, '')), ''),
         replied_at = case when nullif(btrim(coalesce(p_reply, '')), '') is null then null else now() end
   where id = rv.id;
end;
$$;

-- 5. Reviews of one influencer with the reviewing brand's public name (brand profiles are otherwise private)
create or replace function public.influencer_reviews(p_influencer_id uuid, p_limit integer default 20)
returns table (id uuid, rating smallint, comment text, influencer_reply text, replied_at timestamptz,
               created_at timestamptz, brand_name text, brand_avatar text, booking_title text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select r.id, r.rating, r.comment, r.influencer_reply, r.replied_at, r.created_at,
         coalesce(nullif(btrim(p.company_name), ''), nullif(btrim(p.full_name), ''), 'A brand') as brand_name,
         p.avatar_url as brand_avatar,
         b.title as booking_title
    from public.reviews r
    left join public.profiles p on p.id = r.brand_id
    left join public.bookings b on b.id = r.booking_id
   where r.influencer_id = p_influencer_id
     and auth.uid() is not null
   order by r.created_at desc
   limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

revoke all on function public.submit_review(uuid, integer, text) from public, anon;
revoke all on function public.reply_to_review(uuid, text) from public, anon;
revoke all on function public.influencer_reviews(uuid, integer) from public, anon;
revoke all on function public._refresh_influencer_rating(uuid) from public, anon, authenticated;
revoke all on function public._reviews_after_change() from public, anon, authenticated;
grant execute on function public.submit_review(uuid, integer, text) to authenticated;
grant execute on function public.reply_to_review(uuid, text) to authenticated;
grant execute on function public.influencer_reviews(uuid, integer) to authenticated;

revoke all on table public.reviews from anon;
revoke insert, update, delete, truncate on table public.reviews from authenticated;
grant select on table public.reviews to authenticated;

commit;
