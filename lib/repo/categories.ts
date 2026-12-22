import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { CATEGORY_COLORS, defaultCategories } from "../defaults";
import { categoriesFileSchema, type Category } from "../schemas";
import { createJsonIfMissing, readJson, updateJson } from "../storage/json-store";
import { dataScope } from "../storage/scope";

/** users/<id>/categories.json */
const categoriesKey = async () => (await dataScope()).key("categories.json");

export const getCategories = cache(async (): Promise<Category[]> => {
  const key = await categoriesKey();
  const stored = await readJson(key, categoriesFileSchema);
  if (stored) return stored.categories;
  const seeded = defaultCategories(new Date().toISOString());
  await createJsonIfMissing(key, categoriesFileSchema, seeded);
  return ((await readJson(key, categoriesFileSchema)) ?? seeded).categories;
});

export type CategoryInput = Pick<Category, "name" | "type" | "percentage" | "isSavings" | "color">;

function normalize(input: CategoryInput): CategoryInput {
  return input.type === "income" ? { ...input, percentage: 0, isSavings: false } : input;
}

function assertAllocation(categories: Category[]) {
  const total = categories
    .filter((c) => c.type === "expense")
    .reduce((sum, c) => sum + c.percentage, 0);
  if (total > 100.0001) {
    throw new Error(`Expense allocations would total ${total.toFixed(1)}%, which exceeds 100%.`);
  }
}

function assertUniqueName(categories: Category[], name: string, type: Category["type"], exceptId?: string) {
  const clash = categories.some(
    (c) => c.id !== exceptId && c.type === type && c.name.toLowerCase() === name.trim().toLowerCase(),
  );
  if (clash) throw new Error(`A ${type} category named "${name}" already exists.`);
}

export function nextColor(categories: Category[]) {
  const used = new Set(categories.map((c) => c.color.toLowerCase()));
  return CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length];
}

const fallback = () => defaultCategories(new Date().toISOString());

export async function createCategory(input: CategoryInput) {
  return updateJson(await categoriesKey(), categoriesFileSchema, fallback, (file) => {
    const data = normalize(input);
    assertUniqueName(file.categories, data.name, data.type);
    const now = new Date().toISOString();
    const category: Category = { id: randomUUID(), ...data, createdAt: now, updatedAt: now };
    file.categories.push(category);
    assertAllocation(file.categories);
    return { next: file, result: category };
  });
}

export async function updateCategory(id: string, input: CategoryInput) {
  return updateJson(await categoriesKey(), categoriesFileSchema, fallback, (file) => {
    const index = file.categories.findIndex((c) => c.id === id);
    if (index === -1) throw new Error("Category not found.");
    const data = normalize(input);
    assertUniqueName(file.categories, data.name, data.type, id);
    file.categories[index] = { ...file.categories[index], ...data, updatedAt: new Date().toISOString() };
    assertAllocation(file.categories);
    return { next: file, result: file.categories[index] };
  });
}

export async function deleteCategory(id: string) {
  return updateJson(await categoriesKey(), categoriesFileSchema, fallback, (file) => {
    const target = file.categories.find((c) => c.id === id);
    if (!target) throw new Error("Category not found.");
    if (file.categories.filter((c) => c.type === target.type).length <= 1) {
      throw new Error(`Keep at least one ${target.type} category.`);
    }
    file.categories = file.categories.filter((c) => c.id !== id);
    return { next: file, result: target };
  });
}

/** Rebalance: set every expense category's percentage in one atomic write. */
export async function setAllocations(percentages: Record<string, number>) {
  return updateJson(await categoriesKey(), categoriesFileSchema, fallback, (file) => {
    const now = new Date().toISOString();
    file.categories = file.categories.map((c) =>
      c.type === "expense" && percentages[c.id] !== undefined
        ? { ...c, percentage: percentages[c.id], updatedAt: now }
        : c,
    );
    assertAllocation(file.categories);
    return { next: file, result: file.categories };
  });
}
