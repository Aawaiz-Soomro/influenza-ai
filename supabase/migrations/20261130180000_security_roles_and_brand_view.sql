-- Security fixes from the full-site audit (2026-11-30)
--
-- 1. brand_profiles was a SECURITY DEFINER view over profiles that anyone (even signed-out visitors) could read:
--    every brand's email, name and details. Nothing in the website or backend uses it (brand names come from the
--    checked function brand_public_profiles), so it is dropped.
-- 2. Role checks in the database, not only in the website:
--    * only brand accounts can create campaigns and send collaboration requests;
--    * only influencer accounts can create an influencer profile;
--    * users can no longer add a role to themselves (the sign-up trigger sets the one role; a client insert let an
--      influencer also become a brand).

begin;

drop view if exists public.brand_profiles;

drop policy if exists "Brands insert own campaigns" on public.campaigns;
create policy "Brands insert own campaigns" on public.campaigns
  for insert to authenticated
  with check (auth.uid() = brand_id and public.has_role(auth.uid(), 'brand'));

drop policy if exists "Brands insert inquiries" on public.inquiries;
create policy "Brands insert inquiries" on public.inquiries
  for insert to authenticated
  with check (auth.uid() = brand_id
              and public.has_role(auth.uid(), 'brand')
              and status in ('pending', 'awaiting_creator'));

drop policy if exists "Influencers can insert own" on public.influencers;
create policy "Influencers can insert own" on public.influencers
  for insert to authenticated
  with check (auth.uid() = user_id and public.has_role(auth.uid(), 'influencer'));

drop policy if exists "Users can insert own role" on public.user_roles;
revoke insert, update, delete on table public.user_roles from anon, authenticated;

commit;
