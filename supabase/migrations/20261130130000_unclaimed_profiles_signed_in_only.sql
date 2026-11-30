-- Unclaimed (dataset) influencer profiles are visible only to signed-in users (agreed "claim your profile" plan).
-- Registered influencers (user_id set) stay publicly readable, as before. The AI backend uses the service key and is unaffected.

begin;

drop policy if exists "Anyone can read influencers" on public.influencers;

drop policy if exists "Public reads registered influencers" on public.influencers;
create policy "Public reads registered influencers" on public.influencers
  for select to anon
  using (user_id is not null);

drop policy if exists "Signed-in users read influencers" on public.influencers;
create policy "Signed-in users read influencers" on public.influencers
  for select to authenticated
  using (true);

commit;
