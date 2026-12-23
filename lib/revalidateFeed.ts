import { revalidatePath } from "next/cache";

/** After a source changes, rebuild the ISR feed now instead of waiting for the hourly revalidate. */
export function revalidateFeed() {
  revalidatePath("/");
  revalidatePath("/api/changelog");
}
