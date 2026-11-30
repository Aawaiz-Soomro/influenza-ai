import { supabase } from "@/lib/supabase";

/**
 * Collaboration workflow (database: supabase/migrations/20261129120000_booking_workflow.sql,
 * 20261129150000_reviews_reputation.sql, 20261130140000_claim_your_profile.sql).
 *
 *   brand sends a request (inquiry) ........ "pending"            creator can accept / decline
 *     ...to a profile nobody has claimed ... "awaiting_creator"   waits until the creator joins and claims it
 *   creator accepts -> booking ............. "confirmed"
 *   creator starts work .................... "in_progress"
 *   creator submits the deliverable ........ "delivered"
 *   brand approves ......................... "completed"   (or asks for a revision -> back to "in_progress")
 *   brand reviews the creator (1-5 stars), creator can reply
 *
 * Every status change goes through a checked database function, so these helpers only call those functions.
 * One "Collab" = a request plus the booking it turned into (if any).
 */

export type CollabStatus =
  | "awaiting_creator"
  | "pending"
  | "declined"
  | "cancelled"
  | "confirmed"
  | "in_progress"
  | "delivered"
  | "completed";

export type Milestone = { status: string; at: string; by: "brand" | "influencer"; note: string | null };
export type Deliverable = { id: string; file_url: string | null; notes: string | null; created_at: string };
export type Review = { id: string; rating: number; comment: string | null; influencer_reply: string | null; created_at: string };
export type PackageInfo = { id: string; tier: string | null; name: string | null; price: number | null; delivery_days: number | null; revisions: number | null };

export type Collab = {
  id: string;                     // request id (or booking id for bookings made before requests existed)
  inquiry_id: string | null;
  booking_id: string | null;
  brand_id: string;
  influencer_id: string | null;
  campaign_id: string | null;
  status: CollabStatus;
  title: string;
  message: string;
  budget_range: string | null;
  timeline: string | null;
  response_note: string | null;
  created_at: string;
  updated_at: string | null;
  due_date: string | null;
  agreed_price: number | null;
  package: PackageInfo | null;
  milestones: Milestone[];
  revisions_used: number;
  deliverables: Deliverable[];
  review: Review | null;
  influencer_name: string | null;
  influencer_avatar: string | null;
  influencer_handle: string | null;
  influencer_claimed: boolean;
  brand_name: string | null;
};

export const STAGES: { key: CollabStatus; label: string }[] = [
  { key: "pending", label: "Requested" },
  { key: "confirmed", label: "Accepted" },
  { key: "in_progress", label: "In progress" },
  { key: "delivered", label: "Delivered" },
  { key: "completed", label: "Completed" },
];

/** A creator with one of these on a campaign cannot be booked again for it. */
export const OPEN_STATUSES: CollabStatus[] = ["awaiting_creator", "pending", "confirmed", "in_progress", "delivered", "completed"];
export const ACTIVE_STATUSES: CollabStatus[] = ["confirmed", "in_progress", "delivered"];

export const isOpenBooking = (status: string | null | undefined) => OPEN_STATUSES.includes((status ?? "") as CollabStatus);

export const bookingStatusLabel = (status: string | null | undefined) =>
  ({
    awaiting_creator: "Waiting for creator to join",
    pending: "Awaiting creator",
    declined: "Declined",
    cancelled: "Cancelled",
    confirmed: "Accepted",
    in_progress: "In progress",
    delivered: "Delivered",
    completed: "Completed",
  })[(status ?? "") as CollabStatus] ?? (status || "unknown");

export const bookingStatusTone = (status: string | null | undefined) => {
  switch (status) {
    case "awaiting_creator":
      return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30";
    case "pending":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
    case "confirmed":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30";
    case "in_progress":
    case "active":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "delivered":
      return "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30";
    case "completed":
      return "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30";
    case "declined":
      return "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
};

export const formatPKR = (n: number | null | undefined) => (n == null ? "—" : `PKR ${Number(n).toLocaleString()}`);
export const formatDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------------------------------
type InquiryRow = {
  id: string; brand_id: string; influencer_id: string | null; campaign_id: string | null; campaign_name: string | null;
  campaign_description: string | null; budget_range: string | null; timeline: string | null; status: string;
  response_note: string | null; created_at: string; package: PackageInfo | null;
  influencer: { name: string | null; avatar_url: string | null; instagram_handle: string | null; user_id: string | null } | null;
};
type BookingRow = {
  id: string; inquiry_id: string | null; brand_id: string; influencer_id: string; campaign_id: string | null; title: string | null;
  agreed_price: number | null; due_date: string | null; status: string; milestones: Milestone[] | null; created_at: string;
  updated_at: string | null; package: PackageInfo | null;
  influencer: { name: string | null; avatar_url: string | null; instagram_handle: string | null; user_id: string | null } | null;
};

const PKG = "package:influencer_packages(id, tier, name, price, delivery_days, revisions)";
const INF = "influencer:influencers(name, avatar_url, instagram_handle, user_id)";

/** Requests saved by the old inquiry dialog put "campaign name\n\nmessage" in campaign_description. */
const splitDescription = (name: string | null, d: string | null) => {
  const text = (d ?? "").trim();
  if (name?.trim()) return { title: name.trim(), message: text };
  const parts = text.split("\n\n");
  return { title: parts[0]?.trim() || "Collaboration request", message: parts.slice(1).join("\n\n").trim() };
};

const normaliseBookingStatus = (s: string): CollabStatus =>
  s === "inquiry" ? "confirmed" : s === "active" ? "in_progress" : (s as CollabStatus);

/** All collaborations of a brand or of an influencer, newest first. */
export async function fetchCollabs(filter: { brandId?: string; influencerId?: string }): Promise<Collab[]> {
  let iq = supabase
    .from("inquiries")
    .select(`id, brand_id, influencer_id, campaign_id, campaign_name, campaign_description, budget_range, timeline, status, response_note, created_at, ${PKG}, ${INF}`)
    .order("created_at", { ascending: false });
  let bq = supabase
    .from("bookings")
    .select(`id, inquiry_id, brand_id, influencer_id, campaign_id, title, agreed_price, due_date, status, milestones, created_at, updated_at, ${PKG}, ${INF}`)
    .order("created_at", { ascending: false });
  if (filter.brandId) { iq = iq.eq("brand_id", filter.brandId); bq = bq.eq("brand_id", filter.brandId); }
  if (filter.influencerId) { iq = iq.eq("influencer_id", filter.influencerId); bq = bq.eq("influencer_id", filter.influencerId); }

  const [iRes, bRes] = await Promise.all([iq, bq]);
  if (iRes.error) throw new Error(iRes.error.message);
  if (bRes.error) throw new Error(bRes.error.message);
  const inquiries = (iRes.data ?? []) as unknown as InquiryRow[];
  const bookings = (bRes.data ?? []) as unknown as BookingRow[];
  const bookingIds = bookings.map((b) => b.id);

  const [delRes, revRes, brandRes] = await Promise.all([
    bookingIds.length
      ? supabase.from("deliverables").select("id, booking_id, file_url, notes, created_at").in("booking_id", bookingIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    bookingIds.length
      ? supabase.from("reviews").select("id, booking_id, rating, comment, influencer_reply, created_at").in("booking_id", bookingIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.rpc("brand_public_profiles", {
      p_ids: [...new Set([...inquiries.map((i) => i.brand_id), ...bookings.map((b) => b.brand_id)])],
    }),
  ]);
  const deliverables = (delRes.data ?? []) as (Deliverable & { booking_id: string })[];
  const reviews = (revRes.data ?? []) as (Review & { booking_id: string })[];
  const brands = Object.fromEntries(
    ((brandRes.data ?? []) as { id: string; company_name: string | null; full_name: string | null }[]).map((b) => [
      b.id,
      b.company_name?.trim() || b.full_name?.trim() || null,
    ]),
  );
  const byInquiry = new Map(bookings.filter((b) => b.inquiry_id).map((b) => [b.inquiry_id as string, b]));

  const fromBooking = (b: BookingRow | undefined) => {
    if (!b) return {};
    const ms = b.milestones ?? [];
    return {
      booking_id: b.id,
      status: normaliseBookingStatus(b.status),
      due_date: b.due_date,
      agreed_price: b.agreed_price,
      milestones: ms,
      revisions_used: ms.filter((m) => m.status === "revision_requested").length,
      deliverables: deliverables.filter((d) => d.booking_id === b.id),
      review: reviews.find((r) => r.booking_id === b.id) ?? null,
      updated_at: b.updated_at,
      package: b.package,
    };
  };

  const out: Collab[] = inquiries.map((q) => {
    const b = byInquiry.get(q.id);
    const { title, message } = splitDescription(q.campaign_name, q.campaign_description);
    const status: CollabStatus =
      q.status === "accepted" ? "confirmed" : q.status === "contacted" || q.status === "closed" ? "cancelled" : (q.status as CollabStatus);
    return {
      id: q.id, inquiry_id: q.id, booking_id: null, brand_id: q.brand_id, influencer_id: q.influencer_id, campaign_id: q.campaign_id,
      status, title, message, budget_range: q.budget_range, timeline: q.timeline, response_note: q.response_note,
      created_at: q.created_at, updated_at: null, due_date: null, agreed_price: q.package?.price ?? null, package: q.package,
      milestones: [], revisions_used: 0, deliverables: [], review: null,
      influencer_name: q.influencer?.name ?? null, influencer_avatar: q.influencer?.avatar_url ?? null,
      influencer_handle: q.influencer?.instagram_handle ?? null, influencer_claimed: !!q.influencer?.user_id,
      brand_name: brands[q.brand_id] ?? null,
      ...fromBooking(b),
    } as Collab;
  });

  // bookings created before requests existed (no inquiry behind them)
  for (const b of bookings.filter((x) => !x.inquiry_id)) {
    out.push({
      id: b.id, inquiry_id: null, booking_id: b.id, brand_id: b.brand_id, influencer_id: b.influencer_id, campaign_id: b.campaign_id,
      status: "confirmed", title: b.title?.trim() || "Collaboration", message: "", budget_range: null, timeline: null,
      response_note: null, created_at: b.created_at, updated_at: null, due_date: null, agreed_price: null, package: null,
      milestones: [], revisions_used: 0, deliverables: [], review: null,
      influencer_name: b.influencer?.name ?? null, influencer_avatar: b.influencer?.avatar_url ?? null,
      influencer_handle: b.influencer?.instagram_handle ?? null, influencer_claimed: !!b.influencer?.user_id,
      brand_name: brands[b.brand_id] ?? null,
      ...fromBooking(b),
    } as Collab);
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// ---------------------------------------------------------------------------------------------------------------------
// Actions (each returns an error message, or null on success)
// ---------------------------------------------------------------------------------------------------------------------

/** Brand asks a creator to work on a campaign. Uses the creator's basic package unless one is given. */
export async function createBooking(input: {
  campaignId: string;
  influencerId: string;
  brandId: string;
  campaignName?: string | null;
  message?: string | null;
  packageId?: string | null;
}): Promise<string | null> {
  try {
    let packageId = input.packageId ?? null;
    if (!packageId) {
      const { data } = await supabase
        .from("influencer_packages")
        .select("id, tier, price")
        .eq("influencer_id", input.influencerId)
        .order("price", { ascending: true })
        .limit(1);
      packageId = (data?.[0] as { id: string } | undefined)?.id ?? null;
    }
    const { error } = await supabase.from("inquiries").insert({
      brand_id: input.brandId,
      influencer_id: input.influencerId,
      campaign_id: input.campaignId,
      campaign_name: input.campaignName ?? null,
      campaign_description: input.message ?? "",
      package_id: packageId,
      status: "pending",               // the database turns this into "awaiting_creator" for unclaimed profiles
    });
    return error ? error.message : null;
  } catch (e) {
    return errMsg(e);
  }
}

/** Brand withdraws a request, or either side cancels a booking that has not been delivered yet. */
export async function cancelBooking(c: Pick<Collab, "status" | "inquiry_id" | "booking_id">, note?: string): Promise<string | null> {
  if ((c.status === "pending" || c.status === "awaiting_creator") && c.inquiry_id) {
    const { error } = await supabase.rpc("cancel_inquiry", { p_inquiry_id: c.inquiry_id });
    return error ? error.message : null;
  }
  if (c.booking_id) return advanceBooking(c.booking_id, "cancelled", { note });
  return "This request can no longer be cancelled.";
}

/** Creator accepts or declines a request. Accepting creates the booking. */
export async function respondToBooking(inquiryId: string, accept: boolean, note?: string): Promise<{ status: CollabStatus } | { error: string }> {
  const { error } = await supabase.rpc("respond_to_inquiry", { p_inquiry_id: inquiryId, p_accept: accept, p_note: note ?? null });
  if (error) return { error: error.message };
  return { status: accept ? "confirmed" : "declined" };
}

/**
 * Move a booking forward. Creator: confirmed -> in_progress, in_progress -> delivered (needs a link or a note).
 * Brand: delivered -> completed, or delivered -> in_progress to ask for a revision. Either side: cancel before delivery.
 */
export async function advanceBooking(
  bookingId: string,
  status: "in_progress" | "delivered" | "completed" | "cancelled",
  opts: { note?: string; link?: string } = {},
): Promise<string | null> {
  const { error } = await supabase.rpc("update_booking_status", {
    p_booking_id: bookingId,
    p_status: status,
    p_note: opts.note?.trim() || null,
    p_link: opts.link?.trim() || null,
  });
  return error ? error.message : null;
}

export async function submitReview(bookingId: string, rating: number, comment?: string): Promise<string | null> {
  const { error } = await supabase.rpc("submit_review", { p_booking_id: bookingId, p_rating: rating, p_comment: comment?.trim() || null });
  return error ? error.message : null;
}

export async function replyToReview(reviewId: string, reply: string): Promise<string | null> {
  const { error } = await supabase.rpc("reply_to_review", { p_review_id: reviewId, p_reply: reply });
  return error ? error.message : null;
}
