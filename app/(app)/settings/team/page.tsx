import { getContext, isAdmin } from "@/lib/db";
import { SettingsTabs } from "@/components/SettingsTabs";
import { ActionForm } from "@/components/ActionForm";
import { addMember, changeRole } from "../actions";

export const metadata = { title: "Team" };

const ROLE_HELP = {
  owner: "Everything, including settings",
  admin: "Office: prices, sends and tracks change orders, edits settings",
  foreman: "Field: logs tickets, collects signatures and photos. Doesn't see prices.",
};

export default async function TeamPage() {
  const { session, repo } = await getContext();
  const admin = isAdmin(session);
  const members = await repo.listMembers();
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h1 mb-4">Settings</h1>
      <SettingsTabs current="/settings/team" />
      <section className="card mb-6 divide-y divide-line">
        {members.map((m) => (
          <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-semibold">{m.full_name || m.email}</p>
              <p className="text-sm text-muted">{m.email}</p>
            </div>
            {admin && m.user_id !== session.userId ? (
              <form action={changeRole} className="flex gap-2">
                <input type="hidden" name="user_id" value={m.user_id} />
                <select name="role" defaultValue={m.role} className="input w-auto">
                  <option value="foreman">Foreman</option><option value="admin">Office admin</option><option value="owner">Owner</option>
                </select>
                <button className="btn-secondary btn-sm">Change</button>
              </form>
            ) : (
              <span className="badge bg-paper text-muted capitalize">{m.role === "admin" ? "Office admin" : m.role}</span>
            )}
          </div>
        ))}
      </section>

      {admin && (
        <section className="card p-4 sm:p-5">
          <h2 className="mb-1 font-bold">Add a person</h2>
          <p className="mb-4 text-sm text-muted">Set a temporary password and give it to them. They sign in at this same web address on their phone.</p>
          <ActionForm action={addMember} submitLabel="Add person" resetOnOk>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="full_name">Name</label><input id="full_name" name="full_name" className="input" required /></div>
              <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" required /></div>
              <div>
                <label className="label" htmlFor="role">Role</label>
                <select id="role" name="role" className="input" defaultValue="foreman">
                  <option value="foreman">Foreman</option><option value="admin">Office admin</option>
                </select>
              </div>
              <div><label className="label" htmlFor="password">Temporary password</label><input id="password" name="password" className="input" minLength={8} required autoComplete="off" /></div>
            </div>
            <ul className="space-y-1 text-xs text-muted">
              {Object.entries(ROLE_HELP).map(([k, v]) => <li key={k}><span className="font-semibold capitalize">{k === "admin" ? "Office admin" : k}:</span> {v}</li>)}
            </ul>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
