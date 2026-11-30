-- Booking workflow (FYP-2 deliverable: "inquiry, acceptance and booking status stages, package selection")
--
-- Flow:
--   brand sends inquiry (optionally for a package and one of its campaigns)      inquiries.status = pending
--   influencer accepts or declines                                               accepted / declined
--   brand may withdraw a pending inquiry                                         cancelled
--   accepting creates a booking                                                  bookings.status  = confirmed
--   influencer starts work                                                       in_progress (due date set from the package)
--   influencer submits the deliverable (link + notes)                            delivered
--   brand approves -> completed, or requests a revision -> back to in_progress (limited by the package's revisions)
--   either side may cancel before delivery                                       cancelled
-- Every change is appended to bookings.milestones as {status, at, by, note}, so the booking keeps its own timeline.
-- All state changes go through SECURITY DEFINER functions that check who is calling; direct UPDATEs of status are
-- no longer allowed, so a booking cannot jump to "completed" without a delivery.
-- Additive: existing rows keep working (legacy inquiry statuses 'contacted'/'closed' and booking statuses 'active'/'inquiry'
-- remain valid). In-app messaging and payments are out of scope.

begin;

-- 0. Fix influencer sign-up: the trigger inserted into influencers.handle, a column that no longer exists,
--    so every influencer sign-up since then failed with "Database error saving new user".
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _role text;
  _full_name text;
  _company_name text;
  _social_handle text;
begin
  _full_name := coalesce(new.raw_user_meta_data->>'full_name', '');
  _role := new.raw_user_meta_data->>'role';
  _company_name := new.raw_user_meta_data->>'company_name';
  _social_handle := new.raw_user_meta_data->>'social_handle';

  insert into public.profiles (id, email, full_name, company_name)
  values (new.id, new.email, _full_name, _company_name);

  if _role is not null and _role in ('brand', 'influencer') then
    insert into public.user_roles (user_id, role)
    values (new.id, _role::app_role);
  end if;

  if _role = 'influencer' then
    insert into public.influencers (user_id, name, instagram_handle)
    values (new.id, _full_name, coalesce(_social_handle, ''));
  end if;

  return new;
end;
$function$;

-- 1. Inquiries: what was asked for, and the influencer's answer
alter table public.inquiries
  add column if not exists package_id    uuid references public.influencer_packages(id) on delete set null,
  add column if not exists campaign_id   uuid references public.campaigns(id) on delete set null,
  add column if not exists campaign_name text,
  add column if not exists timeline      text,
  add column if not exists response_note text,
  add column if not exists responded_at  timestamptz;

alter table public.inquiries drop constraint if exists inquiries_status_check;
alter table public.inquiries add constraint inquiries_status_check
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'contacted', 'closed'));

create index if not exists inquiries_influencer_id_idx on public.inquiries (influencer_id);
create index if not exists inquiries_brand_id_idx on public.inquiries (brand_id);

-- 2. Bookings: link to the inquiry and package, agreed price, due date
alter table public.bookings
  add column if not exists inquiry_id   uuid unique references public.inquiries(id) on delete set null,
  add column if not exists package_id   uuid references public.influencer_packages(id) on delete set null,
  add column if not exists title        text,
  add column if not exists agreed_price integer,
  add column if not exists due_date     date,
  add column if not exists updated_at   timestamptz default now();

alter table public.bookings alter column status set default 'confirmed';
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('confirmed', 'in_progress', 'delivered', 'completed', 'cancelled', 'active', 'inquiry'));

create index if not exists bookings_influencer_id_idx on public.bookings (influencer_id);
create index if not exists bookings_brand_id_idx on public.bookings (brand_id);

-- 3. Row-level security
-- influencers can now see inquiries addressed to them
drop policy if exists "Influencers read own inquiries" on public.inquiries;
create policy "Influencers read own inquiries" on public.inquiries
  for select to authenticated
  using (exists (select 1 from public.influencers i where i.id = inquiries.influencer_id and i.user_id = auth.uid()));

-- brands may only create inquiries in the 'pending' state
drop policy if exists "Brands insert inquiries" on public.inquiries;
create policy "Brands insert inquiries" on public.inquiries
  for insert to authenticated
  with check (auth.uid() = brand_id and status = 'pending');

-- status changes go through the functions below
drop policy if exists "Brands update own inquiries" on public.inquiries;
drop policy if exists "Brands update own bookings" on public.bookings;
drop policy if exists "Brands insert bookings" on public.bookings;

-- 4. Helper: append one event to a booking's timeline
create or replace function public._booking_event(p_status text, p_by text, p_note text)
returns jsonb
language sql
volatile
set search_path to 'public'
as $$
  select jsonb_build_object('status', p_status, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                            'by', p_by, 'note', nullif(btrim(coalesce(p_note, '')), ''));
$$;

-- 5. Influencer accepts or declines an inquiry. Accepting creates the booking. Returns the booking id (or null).
create or replace function public.respond_to_inquiry(p_inquiry_id uuid, p_accept boolean, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  inq public.inquiries%rowtype;
  pkg public.influencer_packages%rowtype;
  new_id uuid;
  v_title text;
begin
  select * into inq from public.inquiries where id = p_inquiry_id for update;
  if not found then raise exception 'Inquiry not found'; end if;
  if not exists (select 1 from public.influencers i where i.id = inq.influencer_id and i.user_id = auth.uid()) then
    raise exception 'Only the influencer this inquiry was sent to can respond';
  end if;
  if inq.status <> 'pending' then
    raise exception 'This inquiry has already been %', inq.status;
  end if;

  if not p_accept then
    update public.inquiries
       set status = 'declined', response_note = nullif(btrim(coalesce(p_note, '')), ''), responded_at = now()
     where id = inq.id;
    return null;
  end if;

  if inq.package_id is not null then
    select * into pkg from public.influencer_packages where id = inq.package_id;
  end if;
  v_title := coalesce(nullif(btrim(inq.campaign_name), ''),
                      nullif(btrim(split_part(coalesce(inq.campaign_description, ''), E'\n', 1)), ''),
                      'Collaboration');

  update public.inquiries
     set status = 'accepted', response_note = nullif(btrim(coalesce(p_note, '')), ''), responded_at = now()
   where id = inq.id;

  insert into public.bookings (campaign_id, influencer_id, brand_id, inquiry_id, package_id, title, agreed_price, status, milestones)
  values (inq.campaign_id, inq.influencer_id, inq.brand_id, inq.id, inq.package_id, v_title, pkg.price, 'confirmed',
          jsonb_build_array(public._booking_event('confirmed', 'influencer', p_note)))
  returning id into new_id;

  return new_id;
end;
$$;

-- 6. Brand withdraws a pending inquiry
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
  if inq.status <> 'pending' then raise exception 'Only pending inquiries can be withdrawn'; end if;
  update public.inquiries set status = 'cancelled', responded_at = now() where id = inq.id;
end;
$$;

-- 7. Move a booking to its next stage. Returns the new status.
create or replace function public.update_booking_status(p_booking_id uuid, p_status text, p_note text default null,
                                                        p_link text default null)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  b public.bookings%rowtype;
  v_inf_id uuid;
  is_brand boolean;
  is_influencer boolean;
  cur text;
  actor text;
  v_days integer;
  v_revisions integer;
  v_used integer;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;

  is_brand := b.brand_id = auth.uid();
  select i.id into v_inf_id from public.influencers i where i.id = b.influencer_id and i.user_id = auth.uid();
  is_influencer := v_inf_id is not null;
  if not is_brand and not is_influencer then raise exception 'Booking not found'; end if;
  actor := case when is_influencer then 'influencer' else 'brand' end;

  -- older rows used 'inquiry' / 'active'
  cur := case b.status when 'inquiry' then 'confirmed' when 'active' then 'in_progress' else b.status end;

  if not (
       (is_influencer and cur = 'confirmed'   and p_status = 'in_progress')
    or (is_influencer and cur = 'in_progress' and p_status = 'delivered')
    or (is_brand      and cur = 'delivered'   and p_status in ('completed', 'in_progress'))
    or (cur in ('confirmed', 'in_progress')   and p_status = 'cancelled')
  ) then
    raise exception 'Cannot change a % booking to % as the %', replace(cur, '_', ' '), replace(p_status, '_', ' '), actor;
  end if;

  if p_status = 'in_progress' and cur = 'confirmed' then
    select delivery_days into v_days from public.influencer_packages where id = b.package_id;
    update public.bookings set due_date = current_date + coalesce(v_days, 7) where id = b.id;
  end if;

  if p_status = 'delivered' then
    if nullif(btrim(coalesce(p_link, '')), '') is null and nullif(btrim(coalesce(p_note, '')), '') is null then
      raise exception 'Add a link to the content or a note describing the delivery';
    end if;
    insert into public.deliverables (booking_id, influencer_id, file_url, file_name, notes, status)
    values (b.id, b.influencer_id, nullif(btrim(coalesce(p_link, '')), ''), 'Delivery', coalesce(p_note, ''), 'submitted');
  end if;

  if cur = 'delivered' and p_status = 'in_progress' then  -- brand asks for a revision
    select revisions into v_revisions from public.influencer_packages where id = b.package_id;
    select count(*) into v_used from jsonb_array_elements(coalesce(b.milestones, '[]'::jsonb)) e
     where e->>'status' = 'revision_requested';
    if v_revisions is not null and v_used >= v_revisions then
      raise exception 'This package includes % revision(s), and all have been used', v_revisions;
    end if;
    update public.deliverables set status = 'revision_requested'
     where booking_id = b.id and status = 'submitted';
  end if;

  if p_status = 'completed' then
    update public.deliverables set status = 'approved' where booking_id = b.id and status = 'submitted';
  end if;

  update public.bookings
     set status = p_status,
         updated_at = now(),
         milestones = coalesce(milestones, '[]'::jsonb) || jsonb_build_array(public._booking_event(
                        case when cur = 'delivered' and p_status = 'in_progress' then 'revision_requested' else p_status end,
                        actor, p_note))
   where id = b.id;

  return p_status;
end;
$$;

-- 8. Brand details an influencer may see: only brands that sent them an inquiry or booked them
create or replace function public.brand_public_profiles(p_ids uuid[])
returns table (id uuid, company_name text, full_name text, avatar_url text, industry text, instagram_handle text, website text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.id, p.company_name, p.full_name, p.avatar_url, p.industry, p.instagram_handle, p.website
    from public.profiles p
   where p.id = any (p_ids)
     and (p.id = auth.uid()
          or exists (select 1 from public.inquiries q join public.influencers i on i.id = q.influencer_id
                      where q.brand_id = p.id and i.user_id = auth.uid())
          or exists (select 1 from public.bookings bk join public.influencers i on i.id = bk.influencer_id
                      where bk.brand_id = p.id and i.user_id = auth.uid()));
$$;

revoke all on function public.respond_to_inquiry(uuid, boolean, text) from public, anon;
revoke all on function public.cancel_inquiry(uuid) from public, anon;
revoke all on function public.update_booking_status(uuid, text, text, text) from public, anon;
revoke all on function public.brand_public_profiles(uuid[]) from public, anon;
grant execute on function public.respond_to_inquiry(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_inquiry(uuid) to authenticated;
grant execute on function public.update_booking_status(uuid, text, text, text) to authenticated;
grant execute on function public.brand_public_profiles(uuid[]) to authenticated;

commit;
