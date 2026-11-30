-- Demo influencers from the research dataset (FYP-2) - PUBLIC VERSION
--
-- The applied migration also inserted 320 creators from the AI gallery (Instagram handle, category, a short public bio,
-- follower / following / post counts and engagement) and back-filled engagement for 92 existing dataset seeds.
-- Those rows come from the Kim et al. research dataset, which is for research use only, so the data is NOT kept in this
-- public repository. The rows are in the Supabase database; a team member can regenerate the SQL with the selection
-- script (kept outside the repo).
--
-- What the data part did:
--   * engagement_rate = (median likes per post + median comments per post) / followers * 100  (the re-ranker's formula)
--   * 35 creators per category (beauty, family, fashion, fitness, food, interior, pet, travel) + 40 "other",
--     spread across Nano / Micro / Macro / Mega
--   * emails and phone numbers removed from bios
--   * three packages per creator copied from an existing seed
-- Note: is_demo was later replaced by the generated column is_claimed (20261130140000_claim_your_profile.sql).

begin;

alter table public.influencers
  add column if not exists is_demo boolean not null default false,
  add column if not exists follower_tier text generated always as (
    case when follower_count is null then null
         when follower_count < 10000 then 'Nano'
         when follower_count < 100000 then 'Micro'
         when follower_count < 1000000 then 'Macro'
         else 'Mega' end) stored;

create index if not exists influencers_follower_tier_idx on public.influencers (follower_tier);

update public.influencers set is_demo = true where user_id is null and not is_demo;

commit;
