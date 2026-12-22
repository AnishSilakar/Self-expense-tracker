"use client";

import { useActionState, useState } from "react";
import type { UserFormState } from "./actions";

type Action = (state: UserFormState, formData: FormData) => Promise<UserFormState>;

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-xs text-red-700">{msg}</p> : null;
}

/** Shows a generated password once, with a copy button. */
function TempPassword({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <p className="font-medium">Temporary password, shown only once:</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="rounded bg-white px-2 py-1 font-mono text-base tracking-wide ring-1 ring-amber-300">{value}</code>
        <button
          type="button"
          className="btn-secondary px-3 py-1 text-xs"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          }}
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-2 text-xs">Share it with the user privately. They will be asked to choose their own password after signing in.</p>
    </div>
  );
}

function Status({ state }: { state: UserFormState }) {
  return (
    <>
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}
      {state.ok && <p role="status" className="alert-success">{state.ok}</p>}
      {state.mail?.ok && <p role="status" className="alert-success">✓ Sign-in details emailed to {state.mail.to}.</p>}
      {state.mail && !state.mail.ok && (
        <p role="alert" className="alert-warning">▲ The email to {state.mail.to} could not be sent ({state.mail.error}). Share the password below with them yourself.</p>
      )}
      {state.tempPassword && <TempPassword value={state.tempPassword} />}
    </>
  );
}

function SendEmailToggle({ id }: { id: string }) {
  return (
    <label htmlFor={id} className="flex items-start gap-2 text-sm text-slate-700">
      <input id={id} type="checkbox" name="sendEmail" value="1" defaultChecked className="mt-0.5 h-4 w-4 accent-emerald-600" />
      <span>
        Email the sign-in details to the user
        <span className="block text-xs text-slate-500">Sends their email, the temporary password and a sign-in link. The password is still shown here too.</span>
      </span>
    </label>
  );
}

export function CreateUserForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  const v = state.ok ? {} : (state.values ?? {});
  return (
    <form action={formAction} className="space-y-4" noValidate key={state.ok ? state.tempPassword : "form"}>
      <Status state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="new-name" className="label">Name</label>
          <input id="new-name" name="name" required maxLength={80} defaultValue={v.name} className="input" aria-invalid={!!fe.name} />
          <Err msg={fe.name} />
        </div>
        <div>
          <label htmlFor="new-email" className="label">Email (used to sign in)</label>
          <input id="new-email" name="email" type="email" required defaultValue={v.email} className="input" aria-invalid={!!fe.email} autoComplete="off" />
          <Err msg={fe.email} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="new-role" className="label">Role</label>
          <select id="new-role" name="role" defaultValue={v.role || "user"} className="input">
            <option value="user">User: own data only</option>
            <option value="admin">Admin: own data + manage users</option>
          </select>
        </div>
        <div>
          <label htmlFor="new-password" className="label">Temporary password (optional)</label>
          <input id="new-password" name="password" type="text" autoComplete="new-password" className="input" placeholder="Leave blank to generate" aria-invalid={!!fe.password} />
          <Err msg={fe.password} />
        </div>
      </div>
      <SendEmailToggle id="new-send" />
      <p className="text-xs text-slate-500">Each user gets their own private income, expenses, categories, budget, alerts and loans, starting from the default setup.</p>
      <button type="submit" disabled={pending} className="btn-primary">{pending ? "Creating…" : "Create account"}</button>
    </form>
  );
}

export function EditUserForm({ action, defaults, isSelf }: {
  action: Action; defaults: { name: string; email: string; role: "admin" | "user"; disabled: boolean }; isSelf: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  const v = { ...defaults, ...(state.values ?? {}) };
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <Status state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="label">Name</label>
          <input id="name" name="name" required maxLength={80} defaultValue={v.name} className="input" aria-invalid={!!fe.name} />
          <Err msg={fe.name} />
        </div>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" required defaultValue={v.email} className="input" aria-invalid={!!fe.email} />
          <Err msg={fe.email} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="role" className="label">Role</label>
          <select id="role" name="role" defaultValue={v.role} disabled={isSelf} className="input">
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          {isSelf && <input type="hidden" name="role" value="admin" />}
          {isSelf && <p className="mt-1 text-xs text-slate-500">You can&apos;t change your own role.</p>}
        </div>
        <div className="flex items-end">
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="disabled" value="1" defaultChecked={defaults.disabled} disabled={isSelf} className="mt-0.5 h-4 w-4 accent-red-600" />
            <span>Account disabled<span className="block text-xs text-slate-500">Can&apos;t sign in; data is kept.</span></span>
          </label>
        </div>
      </div>
      <button type="submit" disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save changes"}</button>
    </form>
  );
}

export function ResetPasswordForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <Status state={state} />
      <div>
        <label htmlFor="reset-password" className="label">New temporary password (optional)</label>
        <input id="reset-password" name="password" type="text" autoComplete="new-password" className="input" placeholder="Leave blank to generate" />
        <Err msg={state.fieldErrors?.password} />
      </div>
      <SendEmailToggle id="reset-send" />
      <button type="submit" disabled={pending} className="btn-secondary">{pending ? "Resetting…" : "Reset password"}</button>
    </form>
  );
}
