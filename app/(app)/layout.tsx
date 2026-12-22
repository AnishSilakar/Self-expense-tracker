import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Sidebar, SidebarLink } from "@/components/sidebar";
import { getCurrentUser } from "@/lib/auth/session";
import { logout } from "../login/actions";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <Sidebar
        extra={
          <Suspense fallback={null}>
            <AdminNav />
          </Suspense>
        }
        footer={
          <Suspense fallback={<div className="skeleton h-12" />}>
            <UserMenu />
          </Suspense>
        }
      />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Suspense fallback={null}>
            <TemporaryPasswordBanner />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}

async function AdminNav() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return null;
  return (
    <>
      <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Administration</p>
      <SidebarLink href="/users" label="Users" icon="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8" />
    </>
  );
}

async function TemporaryPasswordBanner() {
  const user = await getCurrentUser();
  if (!user?.mustChangePassword) return null;
  return (
    <p role="status" className="alert-warning no-print mb-5">
      ● You are signed in with a temporary password.{" "}
      <Link href="/settings#password" className="font-medium underline">Choose your own password</Link> to secure your account.
    </p>
  );
}

async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className="flex items-center gap-3 px-2 py-1">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
        {initials}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
        <p className="truncate text-xs text-slate-500">{user.email}</p>
      </div>
      <form action={logout}>
        <button type="submit" className="btn-ghost px-2 py-1.5 text-xs" title="Sign out">
          Sign out
        </button>
      </form>
    </div>
  );
}
