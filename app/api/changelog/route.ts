import { NextResponse } from "next/server";
import { getChangelog } from "@/lib/fetchChangelog";
import { activeSources } from "@/lib/sourcesStore";

export const revalidate = 3600;

export async function GET() {
  const result = await getChangelog(await activeSources());
  return NextResponse.json(result);
}
