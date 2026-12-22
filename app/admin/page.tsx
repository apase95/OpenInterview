import { AdminScreen } from "../components/workspaces";
import { requireResource } from "../../lib/access";

export default async function Page() {
  const [data, quotas] = await Promise.all([
    requireResource("/admin", "/admin"),
    requireResource("/quotas", "/admin"),
  ]);
  return <AdminScreen data={data} rooms={quotas.rooms} />;
}
