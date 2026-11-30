-- Full AI gallery import (FYP-2 "claim your profile" plan, approved by the team 2026-11-30)
--
-- 33,107 gallery influencers were inserted through the data API from a local script (scratchpad upload.py), with:
--   name / instagram_handle = Instagram username, niche = dataset category, no bio (unclaimed profiles show no personal text),
--   followers / following / posts from the Kim dataset, engagement = (median likes + median comments) / followers * 100,
--   is_demo = true (not registered on the platform / unclaimed).
-- Together with the 439 already present, the database now covers the whole 33,546-influencer matching gallery.
--
-- This migration gives every unclaimed influencer that has a follower tier the three packages, priced by tier
-- (same table as 20261130090000_tier_based_package_prices.sql), and sets rate_per_post to the basic price.
-- Influencers without follower data have no tier, so they get no estimated price.

begin;

with price(tier_label, pkg, amount) as (
  values
    ('Nano',  'basic',   5000), ('Nano',  'standard',  12000), ('Nano',  'premium',  25000),
    ('Micro', 'basic',  15000), ('Micro', 'standard',  35000), ('Micro', 'premium',  75000),
    ('Macro', 'basic',  50000), ('Macro', 'standard', 120000), ('Macro', 'premium', 250000),
    ('Mega',  'basic', 150000), ('Mega',  'standard', 350000), ('Mega',  'premium', 750000)
), tmpl as (
  select p.tier, p.name, p.description, p.delivery_days, p.revisions
    from public.influencer_packages p
    join public.influencers s on s.id = p.influencer_id
   where lower(btrim(s.instagram_handle, '@ ')) = 'michellechawkemakeup'
)
insert into public.influencer_packages (influencer_id, tier, name, description, price, delivery_days, revisions)
select i.id, t.tier, t.name, t.description, pr.amount, t.delivery_days, t.revisions
  from public.influencers i
  join price pr on pr.tier_label = i.follower_tier
  join tmpl t on t.tier = pr.pkg
 where i.is_demo
   and not exists (select 1 from public.influencer_packages x where x.influencer_id = i.id);

update public.influencers i
   set rate_per_post = p.price
  from public.influencer_packages p
 where p.influencer_id = i.id and p.tier = 'basic' and i.is_demo and i.rate_per_post is distinct from p.price;

commit;
