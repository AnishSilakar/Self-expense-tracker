import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, PageHeader, PageSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { emailProviderLabel } from "@/lib/email";
import { getSettings } from "@/lib/repo/settings";
import { getStorage } from "@/lib/storage/driver";
import { AlertsForm, EmailTestForm, PasswordForm, PreferencesForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "Profile & Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Profile & Settings" />
      <Suspense fallback={<PageSkeleton tiles={0} />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  const user = await requireUser();
  const settings = await getSettings();
  const storage = getStorage().name;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Profile">
        <ProfileForm name={user.name} email={user.email} />
      </Card>
      <div id="password" className="min-w-0 scroll-mt-20">
        <Card title="Password" description="Changing it signs out every other device." className="h-full">
          <PasswordForm />
        </Card>
      </div>
      <Card title="Negative balance alerts">
        <AlertsForm recipient={settings.alerts.recipient} enabled={settings.alerts.enabled} />
      </Card>
      <Card title="Email delivery" description="Check that alert emails actually arrive.">
        <EmailTestForm provider={emailProviderLabel()} defaultTo={settings.alerts.recipient} />
      </Card>
      <Card title="Preferences">
        <PreferencesForm currency={settings.currency} timezone={settings.timezone} />
      </Card>
      <Card title="Storage" className="xl:col-span-2">
        <p className="text-sm text-slate-600">
          Data is stored as JSON files in{" "}
          <strong>{storage === "mysql" ? "the MySQL database (TiDB Cloud), one row per document" : storage === "blob" ? "Vercel Blob (private store)" : "the local data/ folder (development)"}</strong>:{" "}
          accounts in <code className="rounded bg-slate-100 px-1 text-xs">users.json</code>, and your own data in a private folder,{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">users/&lt;your id&gt;/</code>:{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">settings.json</code>,{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">categories.json</code>, one file per year,{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">transactions/YYYY.json</code> (grouped by month and then by day), and one file per loan,{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">loans/loan_001.json</code>. Other users cannot see it.
        </p>
      </Card>
    </div>
  );
}
