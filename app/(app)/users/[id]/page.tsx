import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { findUserById } from "@/lib/repo/users";
import { deleteUserAction, resetPasswordAction, updateUserAction } from "../actions";
import { EditUserForm, ResetPasswordForm } from "../forms";
import { RoleBadge } from "../ui";

export const metadata: Metadata = { title: "Manage user" };

export default function ManageUserPage(props: PageProps<"/users/[id]">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense fallback={<><PageHeader title="Manage user" /><div className="skeleton h-96" /></>}>
        <ManageUser params={props.params} />
      </Suspense>
    </div>
  );
}

async function ManageUser({ params }: { params: PageProps<"/users/[id]">["params"] }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const user = await findUserById(id);
  if (!user) notFound();
  const isSelf = user.id === admin.id;

  return (
    <>
      <PageHeader
        title={user.name}
        description={<span className="inline-flex flex-wrap items-center gap-2">{user.email} <RoleBadge role={user.role} disabled={user.disabled} /></span>}
        actions={<Link href="/users" className="btn-secondary">All users</Link>}
      />
      <div className="space-y-6">
        <Card title="Account">
          <EditUserForm
            action={updateUserAction.bind(null, user.id)}
            isSelf={isSelf}
            defaults={{ name: user.name, email: user.email, role: user.role, disabled: !!user.disabled }}
          />
        </Card>

        {!isSelf && (
          <Card title="Reset password" description="Sets a temporary password and signs the user out on every device.">
            <ResetPasswordForm action={resetPasswordAction.bind(null, user.id)} />
          </Card>
        )}

        {!isSelf && (
          <Card title="Delete account" description="Deletes the account and all of its data: income, expenses, categories, budget and loans. This cannot be undone.">
            <form action={deleteUserAction}>
              <input type="hidden" name="id" value={user.id} />
              <ConfirmButton message={`Delete ${user.name} (${user.email}) and ALL of their data? This cannot be undone.`}>Delete account and data</ConfirmButton>
            </form>
            <p className="mt-3 text-xs text-slate-500">To keep the data but block access, tick “Account disabled” above instead.</p>
          </Card>
        )}
      </div>
    </>
  );
}
