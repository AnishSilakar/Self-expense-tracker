import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, PageHeader, PageSkeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { getUsers } from "@/lib/repo/users";
import { createUserAction } from "./actions";
import { CreateUserForm } from "./forms";
import { RoleBadge } from "./ui";

export const metadata: Metadata = { title: "Users" };

export default function UsersPage(props: PageProps<"/users">) {
  return (
    <>
      <PageHeader title="Users" description="Add people to the app. Each account has its own private finances." />
      <Suspense fallback={<PageSkeleton tiles={0} />}>
        <Users searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Users({ searchParams }: { searchParams: PageProps<"/users">["searchParams"] }) {
  const admin = await requireAdmin();
  const [users, params] = await Promise.all([getUsers(), searchParams]);

  return (
    <div className="space-y-6">
      {params.saved === "deleted" && <p role="status" className="alert-success">Account and all of its data deleted.</p>}

      <Card title="Accounts" description={`${users.length} account${users.length === 1 ? "" : "s"}`}>
        <div className="relative -m-5 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Password</th>
                <th>Created</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="font-medium text-slate-900"><Link href={`/users/${u.id}`} className="hover:underline">{u.name}</Link>{u.id === admin.id && <span className="ml-1.5 text-xs font-normal text-slate-500">(you)</span>}</td>
                  <td className="text-slate-600">{u.email}</td>
                  <td><RoleBadge role={u.role} disabled={u.disabled} /></td>
                  <td className="whitespace-nowrap text-xs">{u.mustChangePassword ? <span className="text-amber-800">● Temporary</span> : <span className="text-slate-500">Set by user</span>}</td>
                  <td className="whitespace-nowrap text-slate-600">{formatDate(u.createdAt.slice(0, 10))}</td>
                  <td className="text-right"><Link href={`/users/${u.id}`} className="text-sm font-medium text-emerald-700 hover:underline">Manage</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Add a user" description="There is no public sign-up: accounts are created here.">
        <CreateUserForm action={createUserAction} />
      </Card>
    </div>
  );
}
