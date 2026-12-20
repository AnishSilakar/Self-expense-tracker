import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { getCategories, nextColor } from "@/lib/repo/categories";
import { getSettings } from "@/lib/repo/settings";
import { createCategoryAction } from "../actions";
import { CategoryForm } from "../category-form";

export const metadata: Metadata = { title: "New category" };

export default function NewCategoryPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New category" />
      <Card>
        <Suspense fallback={<div className="skeleton h-80" />}>
          <Form />
        </Suspense>
      </Card>
    </div>
  );
}

async function Form() {
  await requireUser();
  const [categories, settings] = await Promise.all([getCategories(), getSettings()]);
  const allocated = categories.filter((c) => c.type === "expense").reduce((s, c) => s + c.percentage, 0);
  return (
    <CategoryForm
      action={createCategoryAction}
      mode="create"
      currency={settings.currency}
      plannedIncome={settings.defaultMonthlyIncome}
      otherAllocated={allocated}
      defaults={{ name: "", type: "expense", percentage: 0, isSavings: false, color: nextColor(categories) }}
    />
  );
}
