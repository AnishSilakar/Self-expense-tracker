"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/transactions", label: "Income & Expenses", icon: "M4 6h16M4 12h16M4 18h10" },
  { href: "/budget", label: "Budget & Income", icon: "M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H6" },
  { href: "/categories", label: "Categories", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" },
  { href: "/reports/monthly", label: "Monthly Report", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/reports/yearly", label: "Yearly Report", icon: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" },
  { href: "/settings", label: "Profile & Settings", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" },
];

/** Loan Management module: a separate section below the main navigation. */
const LOAN_NAV: { href: string; label: string; icon: string; exact?: boolean }[] = [
  { href: "/loans", label: "Loan Dashboard", icon: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z", exact: true },
  { href: "/loans/list", label: "Existing Loans", icon: "M3 10l9-6 9 6M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18" },
  { href: "/loans/new", label: "Add New Loan", icon: "M12 5v14M5 12h14" },
  { href: "/loans/payments", label: "Monthly Payments", icon: "M3 6h18v12H3zM3 10h18M7 15h3" },
  { href: "/loans/calculator", label: "EMI Calculator", icon: "M5 3h14v18H5zM8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h2M12 18h4" },
  { href: "/loans/schedule", label: "Amortization Schedule", icon: "M4 5h16M4 10h16M4 15h10M4 20h6" },
  { href: "/loans/history", label: "Payment History", icon: "M12 8v4l3 2M3.05 11a9 9 0 11.5 4M3 4v5h5" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/**
 * `extra` holds links that depend on the signed-in user (e.g. the admin-only
 * Users page); it is rendered below the main navigation.
 */
export function Sidebar({ footer, extra }: { footer: ReactNode; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);

  const close = () => setOpen(false);
  const nav = (
    <>
      <Suspense fallback={<NavList active={null} onNavigate={close} />}>
        <ActiveNav onNavigate={close} />
      </Suspense>
      {extra && (
        // Close the mobile drawer when one of these links is followed.
        <div className="px-3 pb-3" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) close(); }}>
          {extra}
        </div>
      )}
    </>
  );

  const brand = (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-6 py-5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">₨</span>
      <span className="font-semibold text-slate-900">Expense Tracker</span>
    </Link>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">₨</span>
          Expense Tracker
        </Link>
        <button type="button" className="btn-ghost px-2" onClick={() => setOpen(true)} aria-label="Open menu">
          <Icon d="M4 6h16M4 12h16M4 18h16" />
        </button>
      </div>

      {/* Mobile drawer */}
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 flex-col bg-white shadow-xl">
            {brand}
            {nav}
            <div className="border-t border-slate-200 p-3">{footer}</div>
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        {brand}
        {nav}
        <div className="border-t border-slate-200 p-3">{footer}</div>
      </aside>
    </>
  );
}

/** usePathname() is request-time data on dynamic routes, so it lives behind Suspense. */
function ActiveNav({ onNavigate }: { onNavigate: () => void }) {
  return <NavList active={usePathname()} onNavigate={onNavigate} />;
}

/** A single sidebar link that highlights itself on its own pages. Render inside Suspense. */
export function SidebarLink({ href, label, icon }: { href: string; label: string; icon: string }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
        active ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      <Icon d={icon} />
      {label}
    </Link>
  );
}

function NavList({ active: pathname, onNavigate }: { active: string | null; onNavigate: () => void }) {
  const link = (item: { href: string; label: string; icon: string; exact?: boolean }) => {
    const active = !!pathname && (pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`)));
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
          active ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <Icon d={item.icon} />
        {item.label}
      </Link>
    );
  };
  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3">
      {NAV.map(link)}
      <p className="mt-4 mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Loan Management</p>
      {LOAN_NAV.map(link)}
    </nav>
  );
}
