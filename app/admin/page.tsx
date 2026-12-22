import { AdminScreen } from "../components/workspaces";
import { requireResource } from "../../lib/access";

export default async function Page() {
  const [data, quotas, trials] = await Promise.all([
    requireResource("/admin", "/admin"),
    requireResource("/quotas", "/admin"),
    requireResource("/admin/trials", "/admin"),
  ]);
  return <AdminScreen data={{ ...data, trials }} rooms={quotas.rooms} />;
}
