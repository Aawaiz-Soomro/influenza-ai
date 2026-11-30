-- Tier-based package prices for demo influencers (FYP-2: budget fit in business-aware re-ranking)
--
-- Before: every influencer had the same packages (15,000 / 35,000 / 75,000), so a brand's budget could not
-- tell a Nano creator from a Mega one. Prices now scale with follower_tier:
--
--   tier    basic     standard   premium
--   Nano      5,000    12,000      25,000
--   Micro    15,000    35,000      75,000   (the old flat prices)
--   Macro    50,000   120,000     250,000
--   Mega    150,000   350,000     750,000
--
-- rate_per_post is set to the basic price so a single number is available for budget filtering / sorting.
-- Only demo profiles (is_demo = true) are changed; real accounts keep the prices their owners set.

begin;

with price(tier_label, pkg, amount) as (
  values
    ('Nano',  'basic',   5000), ('Nano',  'standard',  12000), ('Nano',  'premium',  25000),
    ('Micro', 'basic',  15000), ('Micro', 'standard',  35000), ('Micro', 'premium',  75000),
    ('Macro', 'basic',  50000), ('Macro', 'standard', 120000), ('Macro', 'premium', 250000),
    ('Mega',  'basic', 150000), ('Mega',  'standard', 350000), ('Mega',  'premium', 750000)
)
update public.influencer_packages p
   set price = pr.amount
  from public.influencers i
  join price pr on pr.tier_label = i.follower_tier
 where p.influencer_id = i.id
   and i.is_demo
   and pr.pkg = p.tier;

update public.influencers i
   set rate_per_post = p.price
  from public.influencer_packages p
 where p.influencer_id = i.id
   and p.tier = 'basic'
   and i.is_demo;

commit;
