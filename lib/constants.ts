export const SPLIT_MODES = ["equal", "exact", "percent", "shares"] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export const SPLIT_MODE_LABELS: Record<SplitMode, string> = {
  equal: "Equally",
  exact: "Exact amounts",
  percent: "Percentages",
  shares: "Shares",
};

export const CATEGORIES = [
  "food",
  "groceries",
  "transport",
  "lodging",
  "activities",
  "utilities",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  food: "Food & drink",
  groceries: "Groceries",
  transport: "Transport",
  lodging: "Lodging",
  activities: "Activities",
  utilities: "Utilities",
  other: "Other",
};
