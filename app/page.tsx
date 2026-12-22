import { getChangelog } from "@/lib/fetchChangelog";
import { SOURCES } from "@/lib/sources";
import RadarApp from "./radar-app";

export const revalidate = 3600;

export default async function Home() {
  const { items, failedSources, fetchedAt } = await getChangelog();

  return (
    <RadarApp items={items} sources={SOURCES} failedSources={failedSources} fetchedAt={fetchedAt} />
  );
}
