"use client";

import { useActionState } from "react";
import {
  changePasswordAction,
  sendTestEmailAction,
  updateAlertsAction,
  updatePreferencesAction,
  updateProfileAction,
  verifyEmailAction,
  type FormState,
} from "./actions";

function Feedback({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="alert-error">{state.error}</p>;
  if (state.ok) return <p role="status" className="alert-success">{state.ok}</p>;
  return null;
}

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action, pending] = useActionState(updateProfileAction, {});
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="name" className="label">Name</label>
        <input id="name" name="name" required defaultValue={name} className="input" autoComplete="name" />
      </div>
      <div>
        <label htmlFor="email" className="label">Login email</label>
        <input id="email" name="email" type="email" required defaultValue={email} className="input" autoComplete="email" />
      </div>
      <Feedback state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="current" className="label">Current password</label>
        <input id="current" name="current" type="password" required className="input" autoComplete="current-password" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="next" className="label">New password</label>
          <input id="next" name="next" type="password" required minLength={10} className="input" autoComplete="new-password" />
        </div>
        <div>
          <label htmlFor="confirm" className="label">Confirm new password</label>
          <input id="confirm" name="confirm" type="password" required minLength={10} className="input" autoComplete="new-password" />
        </div>
      </div>
      <Feedback state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Updating…" : "Change password"}</button>
    </form>
  );
}

export function AlertsForm({ recipient, enabled }: { recipient: string; enabled: boolean }) {
  const [state, action, pending] = useActionState(updateAlertsAction, {});
  return (
    <form action={action} className="space-y-4">
      <label className="flex items-start gap-3">
        <input type="checkbox" name="enabled" defaultChecked={enabled} className="mt-0.5 h-4 w-4 accent-emerald-600" />
        <span>
          <span className="block text-sm font-medium text-slate-800">Email me when the monthly balance goes negative</span>
          <span className="block text-xs text-slate-500">Sent once each time a month&apos;s balance drops below zero.</span>
        </span>
      </label>
      <div>
        <label htmlFor="recipient" className="label">Alert recipient</label>
        <input id="recipient" name="recipient" type="email" required defaultValue={recipient} className="input" />
      </div>
      <Feedback state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save alert settings"}</button>
    </form>
  );
}

export function EmailTestForm({ provider, defaultTo }: { provider: string | null; defaultTo: string }) {
  const [sendState, sendAction, sending] = useActionState(sendTestEmailAction, {});
  const [verifyState, verifyAction, verifying] = useActionState(verifyEmailAction, {});
  return (
    <div className="space-y-4">
      {provider ? (
        <p className="text-sm text-slate-600">Sending through <strong className="text-slate-900">{provider}</strong>.</p>
      ) : (
        <p className="alert-warning">No email provider is configured. Set SMTP_USER and SMTP_PASS in the environment.</p>
      )}
      <form action={sendAction} className="space-y-3">
        <div>
          <label htmlFor="testTo" className="label">Send a test email to</label>
          <input id="testTo" name="testTo" type="email" required defaultValue={defaultTo} className="input" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={sending || !provider}>{sending ? "Sending…" : "Send test email"}</button>
          <button formAction={verifyAction} formNoValidate className="btn-secondary" disabled={verifying || !provider}>
            {verifying ? "Checking…" : "Check SMTP login"}
          </button>
        </div>
      </form>
      <Feedback state={verifyState} />
      <Feedback state={sendState} />
    </div>
  );
}

export function PreferencesForm({ currency, timezone }: { currency: string; timezone: string }) {
  const [state, action, pending] = useActionState(updatePreferencesAction, {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="currency" className="label">Currency code</label>
          <input id="currency" name="currency" required maxLength={8} defaultValue={currency} className="input uppercase" />
        </div>
        <div>
          <label htmlFor="timezone" className="label">Timezone</label>
          <input id="timezone" name="timezone" required defaultValue={timezone} className="input" placeholder="Asia/Kathmandu" />
        </div>
      </div>
      <p className="text-xs text-slate-500">The timezone decides which month is &ldquo;current&rdquo;.</p>
      <Feedback state={state} />
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</button>
    </form>
  );
}
