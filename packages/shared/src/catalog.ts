export const PROJECT_CATEGORIES = [
  "development",
  "design",
  "writing",
  "marketing",
  "translation",
  "research",
  "other",
] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ProjectCategory, string> = {
  development: "Development",
  design: "Design",
  writing: "Writing",
  marketing: "Marketing",
  translation: "Translation",
  research: "Research",
  other: "Other",
};

export const PROJECT_STATUSES = ["draft", "published", "closed"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: "Draft",
  published: "Open",
  closed: "Closed",
};
