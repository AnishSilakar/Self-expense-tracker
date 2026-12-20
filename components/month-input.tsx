"use client";

import { useRouter } from "next/navigation";

export function MonthInput({ value, basePath, extra, label }: {
  value: string; basePath: string; extra: Record<string, string>; label: string;
}) {
  const router = useRouter();
  return (
    <label className="relative cursor-pointer">
      <span className="sr-only">Choose month</span>
      <input
        type="month"
        value={value}
        aria-label={`Choose month, currently ${label}`}
        onChange={(e) => {
          if (e.target.value) router.push(`${basePath}?${new URLSearchParams({ ...extra, month: e.target.value })}`);
        }}
        className="rounded-md border-0 bg-transparent px-1 py-1 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/30"
      />
    </label>
  );
}
