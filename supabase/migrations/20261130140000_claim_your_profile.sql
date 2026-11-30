-- "Claim your profile" (FYP-2, agreed with the team 2026-11-30)
--
-- The 33,546 AI-gallery influencers are on the platform as UNCLAIMED profiles (no login behind them).
--   1. is_claimed (generated from user_id) replaces is_demo: true = a real person signed up and owns this profile.
--   2. Brands can still send requests to unclaimed profiles. Those requests are stored as 'awaiting_creator'
--      ("Waiting for creator to join") instead of 'pending', so nobody waits on an answer that cannot come.
--   3. An influencer who signs up with the Instagram handle of an unclaimed profile gets a claim with a short code.
--      They put the code in their Instagram bio; the AI backend (service key) checks the bio and approves the claim.
--      For the demo an admin can approve it from the Supabase SQL editor: select public.approve_profile_claim('<claim id>');
--   4. On approval the profile becomes theirs: the blank sign-up row is removed (its packages move over if they made any),
--      and every 'awaiting_creator' request turns into a normal 'pending' request they can accept or decline.
-- Depends on 20261129120000_booking_workflow.sql.

begin;

-- 1. Claimed flag ---------------------------------------------------------------------------------------------------
alter table public.influencers add column if not exists is_claimed boolean generated always as (user_id is not null) stored;
alter table public.influencers drop column if exists is_demo;
create index if not exists influencers_is_claimed_idx on public.influencers (is_claimed);
create index if not exists influencers_handle_lower_idx on public.influencers (lower(btrim(instagram_handle, '@ ')));

-- 2. Requests to unclaimed profiles -----------------------------------------------------------------------------------
alter table public.inquiries drop constraint if exists inquiries_status_check;
alter table public.inquiries add constraint inquiries_status_check
  check (status in ('awaiting_creator', 'pending', 'accepted', 'declined', 'cancelled', 'contacted', 'closed'));

create or replace function public._inquiry_route_unclaimed()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status = 'pending' and new.influencer_id is not null
     and exists (select 1 from public.influencers i where i.id = new.influencer_id and i.user_id is null) then
    new.status := 'awaiting_creator';
  end if;
  return new;
end;
$$;

drop trigger if exists inquiries_route_unclaimed on public.inquiries;
create trigger inquiries_route_unclaimed
  before insert on public.inquiries
  for each row execute function public._inquiry_route_unclaimed();

-- RLS checks the row after BEFORE triggers, so the brand insert policy must accept the rerouted status
drop policy if exists "Brands insert inquiries" on public.inquiries;
create policy "Brands insert inquiries" on public.inquiries
  for insert to authenticated
  with check (auth.uid() = brand_id and status in ('pending', 'awaiting_creator'));

create or replace function public.cancel_inquiry(p_inquiry_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  inq public.inquiries%rowtype;
begin
  select * into inq from public.inquiries where id = p_inquiry_id for update;
  if not found or inq.brand_id <> auth.uid() then raise exception 'Inquiry not found'; end if;
  if inq.status not in ('pending', 'awaiting_creator') then raise exception 'Only open inquiries can be withdrawn'; end if;
  update public.inquiries set status = 'cancelled', responded_at = now() where id = inq.id;
end;
$$;

-- 3. Claims ---------------------------------------------------------------------------------------------------------
create table if not exists public.profile_claims (
  id             uuid primary key default gen_random_uuid(),
  influencer_id  uuid not null references public.influencers(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  code           text not null,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  note           text,
  created_at     timestamptz not null default now(),
  decided_at     timestamptz
);
create unique index if not exists profile_claims_one_open_per_user
  on public.profile_claims (influencer_id, user_id) where status = 'pending';
create unique index if not exists profile_claims_one_approved
  on public.profile_claims (influencer_id) where status = 'approved';
create index if not exists profile_claims_status_idx on public.profile_claims (status, created_at);

alter table public.profile_claims enable row level security;
drop policy if exists "Users read own claims" on public.profile_claims;
create policy "Users read own claims" on public.profile_claims
  for select to authenticated
  using (user_id = auth.uid());
revoke all on table public.profile_claims from anon;
revoke insert, update, delete, truncate on table public.profile_claims from authenticated;
grant select on table public.profile_claims to authenticated;

create or replace function public._new_claim_code()
returns text
language sql
volatile
set search_path to 'public'
as $$
  select 'INFZ-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
$$;

-- Influencer starts (or re-opens) a claim for the unclaimed profile with this Instagram handle.
create or replace function public.start_profile_claim(p_handle text)
returns table (claim_id uuid, code text, influencer_id uuid, instagram_handle text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_handle text := lower(btrim(coalesce(p_handle, ''), '@ '));
  v_inf public.influencers%rowtype;
  v_claim public.profile_claims%rowtype;
begin
  if v_uid is null then raise exception 'Please sign in first'; end if;
  if not exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role::text = 'influencer') then
    raise exception 'Only influencer accounts can claim a profile';
  end if;
  if v_handle = '' then raise exception 'Enter your Instagram handle'; end if;
  if exists (select 1 from public.influencers i where i.user_id = v_uid and lower(btrim(i.instagram_handle, '@ ')) = v_handle) then
    raise exception 'This profile is already yours';
  end if;

  select * into v_inf from public.influencers i
   where lower(btrim(i.instagram_handle, '@ ')) = v_handle
   order by i.user_id is null desc, i.created_at
   limit 1;
  if not found then raise exception 'No profile with the handle @% is on the platform', v_handle; end if;
  if v_inf.user_id is not null then raise exception 'The profile @% has already been claimed', v_handle; end if;

  select * into v_claim from public.profile_claims c
   where c.influencer_id = v_inf.id and c.user_id = v_uid and c.status = 'pending';
  if not found then
    insert into public.profile_claims (influencer_id, user_id, code)
    values (v_inf.id, v_uid, public._new_claim_code())
    returning * into v_claim;
  end if;

  return query select v_claim.id, v_claim.code, v_inf.id, v_inf.instagram_handle;
end;
$$;

create or replace function public.cancel_profile_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.profile_claims set status = 'cancelled', decided_at = now()
   where id = p_claim_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Claim not found'; end if;
end;
$$;

-- Approve: called by the AI backend (service key) after it finds the code in the Instagram bio,
-- or by an admin from the SQL editor for the demo. Not callable by signed-in users.
create or replace function public.approve_profile_claim(p_claim_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c public.profile_claims%rowtype;
  v_inf public.influencers%rowtype;
  v_blank record;
begin
  select * into c from public.profile_claims where id = p_claim_id for update;
  if not found then raise exception 'Claim not found'; end if;
  if c.status <> 'pending' then raise exception 'This claim is already %', c.status; end if;

  select * into v_inf from public.influencers where id = c.influencer_id for update;
  if v_inf.user_id is not null then raise exception 'The profile has already been claimed'; end if;

  -- the influencer's own sign-up row(s): merge into the claimed profile
  for v_blank in select i.id from public.influencers i where i.user_id = c.user_id and i.id <> v_inf.id loop
    if exists (select 1 from public.inquiries q where q.influencer_id = v_blank.id)
       or exists (select 1 from public.bookings b where b.influencer_id = v_blank.id) then
      raise exception 'This account already has requests or bookings on another profile; merge it manually';
    end if;
    if exists (select 1 from public.influencer_packages p where p.influencer_id = v_blank.id) then
      delete from public.influencer_packages where influencer_id = v_inf.id;           -- their own prices replace the estimates
      update public.influencer_packages set influencer_id = v_inf.id where influencer_id = v_blank.id;
    end if;
    delete from public.influencers where id = v_blank.id;
  end loop;

  update public.influencers set user_id = c.user_id where id = v_inf.id;
  update public.profile_claims set status = 'approved', decided_at = now() where id = c.id;
  update public.profile_claims set status = 'rejected', decided_at = now(), note = 'Profile claimed by another account'
   where influencer_id = v_inf.id and status = 'pending';
  update public.inquiries set status = 'pending' where influencer_id = v_inf.id and status = 'awaiting_creator';

  return v_inf.id;
end;
$$;

create or replace function public.reject_profile_claim(p_claim_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.profile_claims set status = 'rejected', decided_at = now(), note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_claim_id and status = 'pending';
  if not found then raise exception 'Claim not found or already decided'; end if;
end;
$$;

-- 4. Sign-up: an influencer signing up with the handle of an unclaimed profile gets a claim instead of a duplicate profile
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _role text;
  _full_name text;
  _company_name text;
  _social_handle text;
  _target uuid;
begin
  _full_name := coalesce(new.raw_user_meta_data->>'full_name', '');
  _role := new.raw_user_meta_data->>'role';
  _company_name := new.raw_user_meta_data->>'company_name';
  _social_handle := lower(btrim(coalesce(new.raw_user_meta_data->>'social_handle', ''), '@ '));

  insert into public.profiles (id, email, full_name, company_name)
  values (new.id, new.email, _full_name, _company_name);

  if _role is not null and _role in ('brand', 'influencer') then
    insert into public.user_roles (user_id, role)
    values (new.id, _role::app_role);
  end if;

  if _role = 'influencer' then
    if _social_handle <> '' then
      select i.id into _target from public.influencers i
       where lower(btrim(i.instagram_handle, '@ ')) = _social_handle and i.user_id is null
       limit 1;
    end if;
    if _target is not null then
      -- keep a working (blank) profile until the claim is approved; no handle, so it never duplicates the claimed one
      insert into public.influencers (user_id, name, instagram_handle) values (new.id, _full_name, '');
      insert into public.profile_claims (influencer_id, user_id, code) values (_target, new.id, public._new_claim_code());
    else
      insert into public.influencers (user_id, name, instagram_handle) values (new.id, _full_name, _social_handle);
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public._inquiry_route_unclaimed() from public, anon, authenticated;
revoke all on function public._new_claim_code() from public, anon, authenticated;
revoke all on function public.start_profile_claim(text) from public, anon;
revoke all on function public.cancel_profile_claim(uuid) from public, anon;
revoke all on function public.approve_profile_claim(uuid) from public, anon, authenticated;
revoke all on function public.reject_profile_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.start_profile_claim(text) to authenticated;
grant execute on function public.cancel_profile_claim(uuid) to authenticated;
grant execute on function public.approve_profile_claim(uuid) to service_role;
grant execute on function public.reject_profile_claim(uuid, text) to service_role;

commit;
