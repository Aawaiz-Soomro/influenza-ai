-- Public headline numbers for the home page. Returns totals only (no creator rows), so it is safe for signed-out
-- visitors even though unclaimed creator profiles themselves are visible to signed-in users only.
create or replace function public.platform_stats()
returns json
language sql
stable
security definer
set search_path to 'public'
as $$
  select json_build_object(
    'creators_total',      (select count(*) from public.influencers),
    'creators_on_platform',(select count(*) from public.influencers where user_id is not null),
    'brands',              (select count(*) from public.user_roles where role::text = 'brand'),
    'categories',          8,
    'median_engagement',   (select round(percentile_cont(0.5) within group (order by engagement_rate)::numeric, 1)
                              from public.influencers
                             where engagement_rate > 0 and engagement_rate < 100 and follower_count >= 1000),
    'collaborations',      (select count(*) from public.bookings)
  );
$$;

revoke all on function public.platform_stats() from public;
grant execute on function public.platform_stats() to anon, authenticated;
