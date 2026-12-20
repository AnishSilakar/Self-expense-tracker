"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { createCategory, deleteCategory, updateCategory, type CategoryInput } from "@/lib/repo/categories";

export type CategoryFormState = { error?: string; values?: Record<string, string> };

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(60, "Keep the name under 60 characters."),
  type: z.enum(["income", "expense"]),
  percentage: z.coerce.number().min(0, "Percentage can't be negative.").max(100, "Percentage can't exceed 100."),
  isSavings: z.boolean(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour."),
});

function parse(formData: FormData): { input: CategoryInput } | { state: CategoryFormState } {
  const values = {
    name: String(formData.get("name") ?? ""),
    type: String(formData.get("type") ?? ""),
    percentage: String(formData.get("percentage") || "0"),
    color: String(formData.get("color") ?? ""),
    isSavings: formData.get("isSavings") === "on" ? "on" : "",
  };
  const parsed = schema.safeParse({ ...values, isSavings: values.isSavings === "on" });
  if (!parsed.success) return { state: { error: parsed.error.issues[0].message, values } };
  return { input: { ...parsed.data, percentage: Math.round(parsed.data.percentage * 100) / 100 } };
}

export async function createCategoryAction(_prev: CategoryFormState, formData: FormData): Promise<CategoryFormState> {
  await requireUser();
  const result = parse(formData);
  if ("state" in result) return result.state;
  try {
    await createCategory(result.input);
  } catch (error) {
    return { error: (error as Error).message, values: Object.fromEntries(formData) as Record<string, string> };
  }
  redirect("/categories?saved=created");
}

export async function updateCategoryAction(id: string, _prev: CategoryFormState, formData: FormData): Promise<CategoryFormState> {
  await requireUser();
  const result = parse(formData);
  if ("state" in result) return result.state;
  try {
    await updateCategory(id, result.input);
  } catch (error) {
    return { error: (error as Error).message, values: Object.fromEntries(formData) as Record<string, string> };
  }
  redirect("/categories?saved=updated");
}

export async function deleteCategoryAction(formData: FormData) {
  await requireUser();
  const id = String(formData.get("id") ?? "");
  try {
    await deleteCategory(id);
  } catch (error) {
    redirect(`/categories?error=${encodeURIComponent((error as Error).message)}`);
  }
  if (formData.get("redirect") === "list") redirect("/categories?saved=deleted");
  refresh();
}
