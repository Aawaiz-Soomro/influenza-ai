// Booking workflow shared by the brand ("Collaborations") and influencer ("Projects") pages.
// The database side is supabase/migrations/20261129120000_booking_workflow.sql: every status change goes
// through a checked database function, so these helpers only call those functions.
import { supabase } from "@/lib/supabase";

export type InquiryStatus = "pending" | "accepted" | "declined" | "cancelled" | "contacted" | "closed";
export type BookingStatus = "confirmed" | "in_progress" | "delivered" | "completed" | "cancelled" | "active" | "inquiry";

export type Inquiry = {
  id: string;
  brand_id: string;
  influencer_id: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  campaign_description: string | null;
  budget_range: string | null;
  timeline: string | null;
  additional_notes: string | null;
  package_id: string | null;
  status: InquiryStatus;
  response_note: string | null;
  responded_at: string | null;
  created_at: string;
  package?: PackageInfo | null;
};

export type Milestone = { status: string; at: string; by: "brand" | "influencer"; note: string | null };

export type Booking = {
  id: string;
  brand_id: string;
  influencer_id: string;
  campaign_id: string | null;
  inquiry_id: string | null;
  package_id: string | null;
  title: string | null;
  agreed_price: number | null;
  due_date: string | null;
  status: BookingStatus;
  milestones: Milestone[] | null;
  created_at: string;
  updated_at: string | null;
  package?: PackageInfo | null;
};

export type PackageInfo = {
  id: string;
  tier: string | null;
  name: string | null;
  price: number | null;
  delivery_days: number | null;
  revisions: number | null;
};

export type Deliverable = {
  id: string;
  booking_id: string;
  file_url: string | null;
  notes: string | null;
  status: string;
  created_at: string;
};

export type BrandCard = {
  id: string;
  company_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  industry: string | null;
  instagram_handle: string | null;
  website: string | null;
};

export type InfluencerCard = {
  id: string;
  name: string;
  avatar_url: string | null;
  niche: string | null;
  instagram_handle: string | null;
  follower_count: number | null;
};

const PACKAGE_COLS = "id, tier, name, price, delivery_days, revisions";

/** Older rows used "inquiry"/"active"; show them as the stage they correspond to. */
export const normaliseStatus = (s: BookingStatus): Exclude<BookingStatus, "active" | "inquiry"> =>
  s === "inquiry" ? "confirmed" : s === "active" ? "in_progress" : s;

export const BOOKING_STAGES: { key: "confirmed" | "in_progress" | "delivered" | "completed"; label: string }[] = [
  { key: "confirmed", label: "Confirmed" },
  { key: "in_progress", label: "In progress" },
  { key: "delivered", label: "Delivered" },
  { key: "completed", label: "Completed" },
];

export const OPEN_BOOKING_STATUSES: BookingStatus[] = ["confirmed", "in_progress", "delivered", "active", "inquiry"];

export const bookingStatusLabel = (s: BookingStatus) =>
  ({ confirmed: "Confirmed", in_progress: "In progress", delivered: "Delivered", completed: "Completed", cancelled: "Cancelled" })[
    normaliseStatus(s)
  ];

export const inquiryStatusLabel = (s: InquiryStatus) =>
  ({ pending: "Awaiting reply", accepted: "Accepted", declined: "Declined", cancelled: "Withdrawn", contacted: "Contacted", closed: "Closed" })[s] ?? s;

export const statusTone = (s: string) => {
  switch (s) {
    case "pending":
    case "confirmed":
    case "inquiry":
      return "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30";
    case "in_progress":
    case "active":
      return "bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30";
    case "delivered":
      return "bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30";
    case "accepted":
    case "completed":
      return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
};

export const formatPKR = (n: number | null | undefined) => (n == null ? "—" : `PKR ${Number(n).toLocaleString()}`);

export const formatDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

/** Inquiries saved before this workflow put "campaign name\n\nmessage" into campaign_description. */
export const inquiryTitle = (q: Pick<Inquiry, "campaign_name" | "campaign_description">) =>
  q.campaign_name?.trim() || q.campaign_description?.split("\n")[0]?.trim() || "Collaboration request";

export const inquiryMessage = (q: Pick<Inquiry, "campaign_name" | "campaign_description">) => {
  const d = q.campaign_description ?? "";
  if (q.campaign_name) return d.trim();
  const parts = d.split("\n\n");
  return parts.length > 1 ? parts.slice(1).join("\n\n").trim() : "";
};

const unwrap = <T,>(res: { data: T | null; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

export async function fetchInquiries(filter: { brandId?: string; influencerId?: string }) {
  let q = supabase.from("inquiries").select(`*, package:influencer_packages(${PACKAGE_COLS})`).order("created_at", { ascending: false });
  if (filter.brandId) q = q.eq("brand_id", filter.brandId);
  if (filter.influencerId) q = q.eq("influencer_id", filter.influencerId);
  return (unwrap(await q) ?? []) as Inquiry[];
}

export async function fetchBookings(filter: { brandId?: string; influencerId?: string }) {
  let q = supabase.from("bookings").select(`*, package:influencer_packages(${PACKAGE_COLS})`).order("created_at", { ascending: false });
  if (filter.brandId) q = q.eq("brand_id", filter.brandId);
  if (filter.influencerId) q = q.eq("influencer_id", filter.influencerId);
  return (unwrap(await q) ?? []) as Booking[];
}

export async function fetchDeliverables(bookingIds: string[]) {
  if (bookingIds.length === 0) return [] as Deliverable[];
  const res = await supabase
    .from("deliverables")
    .select("id, booking_id, file_url, notes, status, created_at")
    .in("booking_id", bookingIds)
    .order("created_at", { ascending: false });
  return (unwrap(res) ?? []) as Deliverable[];
}

export async function fetchBrandCards(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {} as Record<string, BrandCard>;
  const rows = (unwrap(await supabase.rpc("brand_public_profiles", { p_ids: unique })) ?? []) as BrandCard[];
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

export async function fetchInfluencerCards(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {} as Record<string, InfluencerCard>;
  const res = await supabase
    .from("influencers")
    .select("id, name, avatar_url, niche, instagram_handle, follower_count")
    .in("id", unique);
  const rows = (unwrap(res) ?? []) as InfluencerCard[];
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

export const brandDisplayName = (b?: BrandCard | null) =>
  b?.company_name?.trim() || b?.full_name?.trim() || (b?.instagram_handle ? `@${b.instagram_handle}` : "A brand");

export async function respondToInquiry(inquiryId: string, accept: boolean, note?: string) {
  return unwrap(await supabase.rpc("respond_to_inquiry", { p_inquiry_id: inquiryId, p_accept: accept, p_note: note ?? null })) as string | null;
}

export async function cancelInquiry(inquiryId: string) {
  unwrap(await supabase.rpc("cancel_inquiry", { p_inquiry_id: inquiryId }));
}

export async function updateBookingStatus(bookingId: string, status: BookingStatus, opts: { note?: string; link?: string } = {}) {
  return unwrap(
    await supabase.rpc("update_booking_status", {
      p_booking_id: bookingId,
      p_status: status,
      p_note: opts.note ?? null,
      p_link: opts.link ?? null,
    }),
  ) as string;
}

/** Revisions the brand has already requested on this booking. */
export const revisionsUsed = (b: Booking) => (b.milestones ?? []).filter((m) => m.status === "revision_requested").length;
