-- Estimated prices for creators who have NOT joined yet, scaled by their follower count (UAT B2).
--
-- Before: every unjoined creator of a size had the same price (Nano 5,000 / Micro 15,000 / Macro 50,000 / Mega 150,000).
-- After : basic price ~= 25 x followers^0.62 PKR, with a fixed +/-15% variation per creator (from a hash of its id, so it
--         never changes between visits), rounded to 500, at least 2,000. Standard and premium packages keep their usual
--         ratios (about 2.4x and 5x the basic price). The website labels these prices as estimates.
-- Joined creators (user_id set) keep the prices they chose. Creators with no follower data are not touched.
-- The previous prices are kept in the private "backup" schema (not exposed through the API), so this can be undone.

create schema if not exists backup;
revoke all on schema backup from anon, authenticated;

create table if not exists backup.influencer_prices_20261202 as
  select id, rate_per_post from public.influencers;
create table if not exists backup.influencer_packages_20261202 as
  select id, influencer_id, tier, price from public.influencer_packages;

with est as (
  select id,
         greatest(2000, round(25 * power(follower_count, 0.62)
                  * (0.85 + 0.30 * (abs(hashtext(id::text)) % 1000) / 999.0) / 500) * 500)::int as basic
  from public.influencers
  where user_id is null and follower_count > 0
)
update public.influencers i set rate_per_post = est.basic from est where i.id = est.id;

with est as (
  select id, rate_per_post as basic from public.influencers where user_id is null and follower_count > 0
)
update public.influencer_packages p
set price = case p.tier
              when 'basic'    then est.basic
              when 'standard' then (round(est.basic * 2.4 / 500) * 500)::int
              when 'premium'  then (round(est.basic * 5.0 / 500) * 500)::int
              else p.price end
from est where p.influencer_id = est.id;

-- To undo:
--   update public.influencers i set rate_per_post = b.rate_per_post from backup.influencer_prices_20261202 b where i.id = b.id;
--   update public.influencer_packages p set price = b.price from backup.influencer_packages_20261202 b where p.id = b.id;
