import { LandingPage } from "@/components/landing/landing-page";
import { getDirectoryTools } from "@/lib/data";
import { buildLandingData, type LandingData } from "@/lib/landing";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let data: LandingData | null = null;

  try {
    data = buildLandingData(await getDirectoryTools());
  } catch (error) {
    // The landing page still has to render if the table is unreachable;
    // the figures that need rows simply drop out.
    console.error("[landing] unable to read directory data", error);
  }

  return <LandingPage data={data} />;
}
