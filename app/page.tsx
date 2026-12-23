import { getChangelog } from "@/lib/fetchChangelog";
import { listSources } from "@/lib/sourcesStore";
import RadarApp from "./radar-app";

export const revalidate = 3600;

export default async function Home() {
  const { sources, editable } = await listSources();
  const { items, failedSources, onlyPrereleases, fetchedAt } = await getChangelog(
    sources.filter((s) => !s.paused)
  );

  return (
    <RadarApp
      items={items}
      sources={sources}
      sourcesEditable={editable}
      failedSources={failedSources}
      onlyPrereleases={onlyPrereleases}
      fetchedAt={fetchedAt}
    />
  );
}
