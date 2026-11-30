import { supabase } from "@/lib/supabase";

/**
 * Booking flow:
 *   brand books a matched creator  -> "pending"
 *   creator accepts                -> "active"
 *   creator declines               -> "declined"
 *   brand withdraws a pending ask  -> "cancelled"
 *   (completed is set later, outside this flow)
 */
export type BookingStatus = "pending" | "active" | "declined" | "cancelled" | "completed";

/** A creator with one of these on a campaign cannot be booked again for it. */
export const OPEN_STATUSES: string[] = ["pending", "active", "completed"];

export const isOpenBooking = (status: string | null | undefined) =>
  OPEN_STATUSES.includes((status ?? "").toLowerCase());

export const bookingStatusLabel = (status: string | null | undefined) => {
  const s = (status ?? "").toLowerCase();
  if (s === "pending") return "Awaiting creator";
  return s || "unknown";
};

export const bookingStatusTone = (status: string | null | undefined) => {
  const s = (status ?? "").toLowerCase();
  if (s === "active") return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  if (s === "completed") return "bg-blue-500/15 text-blue-300 border-blue-500/30";
  if (s === "pending") return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  if (s === "declined") return "bg-red-500/15 text-red-300 border-red-500/30";
  return "bg-muted text-muted-foreground border-border";
};

/** Returns an error message, or null on success. */
export async function createBooking(input: {
  campaignId: string;
  influencerId: string;
  brandId: string;
}): Promise<string | null> {
  const { error } = await supabase.from("bookings").insert({
    campaign_id: input.campaignId,
    influencer_id: input.influencerId,
    brand_id: input.brandId,
    status: "pending",
  });
  if (!error) return null;
  // 23505 = unique violation (this creator already has an open request on this campaign)
  if (error.code === "23505") return "This creator already has an open request for this campaign.";
  return error.message;
}

/** Brand withdraws a request the creator has not answered yet. Returns an error message or null. */
export async function cancelBooking(bookingId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("bookings")
    .update({ status: "cancelled" })
    .eq("id", bookingId)
    .eq("status", "pending")
    .select("id");
  if (error) return error.message;
  if (!data || data.length === 0) return "This request was already answered, so it cannot be cancelled.";
  return null;
}

/**
 * Creator accepts or declines a pending request. Goes through a database
 * function so a creator can only change the status of their own pending
 * bookings, nothing else. Returns { status } on success or { error }.
 */
export async function respondToBooking(
  bookingId: string,
  accept: boolean,
): Promise<{ status: BookingStatus } | { error: string }> {
  const { data, error } = await supabase.rpc("respond_to_booking", {
    p_booking_id: bookingId,
    p_accept: accept,
  });
  if (error) return { error: error.message };
  return { status: (data as BookingStatus) ?? (accept ? "active" : "declined") };
}
