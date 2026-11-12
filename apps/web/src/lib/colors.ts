import type { ProjectCategory, ProjectStatus } from "@stelink/shared";

/** Accent colours, mirrored as CSS variables in globals.css. */
export const COLORS = {
  mint: "#45E6B0",
  teal: "#22C3C9",
  lime: "#C8F560",
  amber: "#FFB44A",
  coral: "#FF8468",
  violet: "#A996FF",
  sky: "#5FB6FF",
  slate: "#7C8D95",
} as const;

export const CATEGORY_COLORS: Record<ProjectCategory, string> = {
  development: COLORS.teal,
  design: COLORS.violet,
  writing: COLORS.amber,
  marketing: COLORS.coral,
  translation: COLORS.sky,
  research: COLORS.lime,
  other: COLORS.slate,
};

export const STATUS_COLORS: Record<ProjectStatus, string> = {
  draft: COLORS.amber,
  published: COLORS.mint,
  closed: COLORS.slate,
};
