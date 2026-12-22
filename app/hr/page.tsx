import { HRScreen } from "../components/workspaces";
import { requireResource } from "../../lib/access";

export default async function Page() {
  const data = await requireResource("/interviews", "/hr");
  return <HRScreen campaigns={data.campaigns} rooms={data.rooms} />;
}
