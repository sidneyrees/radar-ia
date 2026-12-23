/** Palette for new sources (client-safe): the first color no source uses yet. */
export const SOURCE_COLORS = [
  "#FF8A65", "#7FD99A", "#8FA8FF", "#C792EA", "#EA4B71", "#E0B33C", "#4285F4", "#74AA9C",
  "#D97757", "#4DD0E1", "#F06292", "#AED581", "#9575CD", "#FFB74D", "#90A4AE", "#26A69A",
];

export function nextColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()));
  const color = SOURCE_COLORS.find((c) => !taken.has(c.toLowerCase())) ?? SOURCE_COLORS[used.length % SOURCE_COLORS.length];
  return color.toLowerCase();
}
