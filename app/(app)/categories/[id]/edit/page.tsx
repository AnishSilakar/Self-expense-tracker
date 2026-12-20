import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { getCategories } from "@/lib/repo/categories";
import { getSettings } from "@/lib/repo/settings";
import { updateCategoryAction } from "../../actions";
import { CategoryForm } from "../../category-form";

export const metadata: Metadata = { title: "Edit category" };

export default function EditCategoryPage(props: PageProps<"/categories/[id]/edit">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit category" />
      <Card>
        <Suspense fallback={<div className="skeleton h-80" />}>
          <Form params={props.params} />
        </Suspense>
      </Card>
    </div>
  );
}

async function Form({ params }: { params: PageProps<"/categories/[id]/edit">["params"] }) {
  await requireUser();
  const [{ id }, categories, settings] = await Promise.all([params, getCategories(), getSettings()]);
  const category = categories.find((c) => c.id === id);
  if (!category) notFound();
  const otherAllocated = categories
    .filter((c) => c.type === "expense" && c.id !== id)
    .reduce((s, c) => s + c.percentage, 0);
  return (
    <CategoryForm
      action={updateCategoryAction.bind(null, id)}
      mode="edit"
      currency={settings.currency}
      plannedIncome={settings.defaultMonthlyIncome}
      otherAllocated={otherAllocated}
      defaults={category}
    />
  );
}
