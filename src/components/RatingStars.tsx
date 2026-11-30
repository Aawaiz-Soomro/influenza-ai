import { Star } from "lucide-react";

/** "★ 4.8 (12 reviews)" — or "No reviews yet" when the creator has none. */
export function RatingStars({
  avg,
  count,
  size = "sm",
  showEmpty = true,
}: {
  avg: number | string | null | undefined;
  count: number | null | undefined;
  size?: "xs" | "sm";
  showEmpty?: boolean;
}) {
  const n = Number(count ?? 0);
  const text = size === "xs" ? "text-[11px]" : "text-xs";
  const icon = size === "xs" ? "w-3 h-3" : "w-3.5 h-3.5";
  if (!n) {
    return showEmpty ? <span className={`${text} text-muted-foreground`}>No reviews yet</span> : null;
  }
  const value = Number(avg ?? 0);
  return (
    <span className={`inline-flex items-center gap-1 ${text}`} title={`${value.toFixed(1)} out of 5 from ${n} review${n === 1 ? "" : "s"}`}>
      <Star className={`${icon} fill-amber-400 text-amber-400`} />
      <span className="font-semibold text-foreground">{value.toFixed(1)}</span>
      <span className="text-muted-foreground">({n} review{n === 1 ? "" : "s"})</span>
    </span>
  );
}
