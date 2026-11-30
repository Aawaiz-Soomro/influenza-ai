-- Polish from the full-site audit (2026-11-30)
--
-- 1. Deliverable files: anyone could read every file in the 'deliverables' bucket and any signed-in user could upload.
--    Files now live under "<booking id>/..." and only that booking's creator can upload; only its brand and creator
--    can read. (The website shares deliverables as links; this protects anything uploaded to storage.)
-- 2. Indexes on columns the website and row-level rules look up constantly (33.5k influencer rows).

begin;

drop policy if exists "Anyone can read deliverables" on storage.objects;
drop policy if exists "Influencers upload deliverables" on storage.objects;
drop policy if exists "Booking parties read deliverables" on storage.objects;
drop policy if exists "Booking creator uploads deliverables" on storage.objects;

create policy "Booking parties read deliverables" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'deliverables'
    and exists (
      select 1 from public.bookings b
       where b.id::text = (storage.foldername(name))[1]
         and (b.brand_id = auth.uid()
              or exists (select 1 from public.influencers i where i.id = b.influencer_id and i.user_id = auth.uid()))
    )
  );

create policy "Booking creator uploads deliverables" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'deliverables'
    and exists (
      select 1 from public.bookings b
        join public.influencers i on i.id = b.influencer_id
       where b.id::text = (storage.foldername(name))[1]
         and i.user_id = auth.uid()
    )
  );

create index if not exists influencers_user_id_idx       on public.influencers (user_id);
create index if not exists campaigns_brand_id_idx        on public.campaigns (brand_id);
create index if not exists inquiries_campaign_id_idx     on public.inquiries (campaign_id);
create index if not exists inquiries_package_id_idx      on public.inquiries (package_id);
create index if not exists bookings_package_id_idx       on public.bookings (package_id);
create index if not exists deliverables_booking_id_idx   on public.deliverables (booking_id);
create index if not exists profile_claims_user_id_idx    on public.profile_claims (user_id);
create index if not exists posts_influencer_id_idx       on public.posts (influencer_id);

commit;
