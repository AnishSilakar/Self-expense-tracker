import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { getConfigProblems } from "@/lib/config-check";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-xl font-bold text-white">
            ₨
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">Expense Tracker</h1>
          <p className="mt-1 text-sm text-slate-500">Sign in to manage your monthly budget</p>
        </div>
        <div className="card p-6">
          <Suspense fallback={<div className="h-52" />}>
            <LoginGate searchParams={props.searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function LoginGate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  // The config check talks to storage, which must happen per request, never
  // while prerendering at build time (the Blob SDK reads the current time).
  await connection();
  const problems = await getConfigProblems();
  if (problems.length > 0) {
    return (
      <div className="space-y-3" role="alert">
        <p className="text-sm font-semibold text-red-800">The app isn&apos;t configured correctly</p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <p className="text-xs text-slate-500">Fix these in Vercel → Project → Settings, then redeploy.</p>
      </div>
    );
  }
  if (await getCurrentUser()) redirect("/dashboard");
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : undefined} />;
}
