/** Role or disabled state, always with an icon and text. */
export function RoleBadge({ role, disabled }: { role: "admin" | "user"; disabled?: boolean }) {
  if (disabled) return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-500/20"><span aria-hidden>■</span>Disabled</span>;
  return role === "admin"
    ? <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-800 ring-1 ring-violet-600/20"><span aria-hidden>★</span>Admin</span>
    : <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 ring-1 ring-blue-600/20"><span aria-hidden>●</span>User</span>;
}
