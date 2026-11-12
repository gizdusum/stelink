import { describe, expect, it } from "vitest";
import {
  fieldErrors,
  parseTagList,
  profileSchema,
  projectFiltersSchema,
  projectSchema,
  proposalSchema,
  signUpSchema,
} from "./schemas";

const validProject = {
  title: "Landing page redesign",
  description: "Redesign our marketing landing page with a responsive layout and new copy.",
  category: "design",
  budgetMin: "500",
  budgetMax: "1500.50",
  deadline: "2027-01-31",
  skills: "Figma, Webflow, figma",
  remoteOk: "on",
};

describe("projectSchema", () => {
  it("normalises a valid form submission", () => {
    const result = projectSchema.parse(validProject);
    expect(result.budgetMin).toBe(50000);
    expect(result.budgetMax).toBe(150050);
    expect(result.skills).toEqual(["Figma", "Webflow"]);
    expect(result.remoteOk).toBe(true);
    expect(result.deadline).toBe("2027-01-31");
  });

  it("treats an empty deadline as null and an unchecked box as false", () => {
    const result = projectSchema.parse({ ...validProject, deadline: "", remoteOk: undefined });
    expect(result.deadline).toBeNull();
    expect(result.remoteOk).toBe(false);
  });

  it("rejects a maximum below the minimum", () => {
    const result = projectSchema.safeParse({ ...validProject, budgetMin: "2000", budgetMax: "100" });
    expect(result.success).toBe(false);
    if (!result.success) expect(fieldErrors(result.error).budgetMax).toMatch(/at least the minimum/);
  });

  it("rejects unknown categories, short text and bad amounts", () => {
    const result = projectSchema.safeParse({
      ...validProject,
      title: "Hi",
      category: "weapons",
      budgetMin: "12.345",
      description: "too short",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(Object.keys(errors).sort()).toEqual(["budgetMin", "category", "description", "title"]);
    }
  });
});

describe("profileSchema", () => {
  const validProfile = {
    displayName: "  Ada   Lovelace ",
    headline: "Product designer",
    bio: "",
    country: "tr",
    timezone: "Europe/Istanbul",
    languages: "English, Turkish",
    skills: "Figma",
    isProvider: "on",
  };

  it("normalises names, country codes and role checkboxes", () => {
    const result = profileSchema.parse(validProfile);
    expect(result.displayName).toBe("Ada Lovelace");
    expect(result.country).toBe("TR");
    expect(result.isProvider).toBe(true);
    expect(result.isClient).toBe(false);
  });

  it("requires at least one role, a real country and a real time zone", () => {
    const result = profileSchema.safeParse({
      ...validProfile,
      isProvider: undefined,
      country: "ZZ",
      timezone: "Mars/Olympus",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(errors.country).toBeDefined();
      expect(errors.timezone).toBeDefined();
      expect(errors.isProvider).toBeDefined();
    }
  });
});

describe("missing form fields", () => {
  it("reports every problem at once with human messages", () => {
    const result = profileSchema.safeParse({ displayName: "Ada" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(errors.country).toBe("Choose a country.");
      expect(errors.timezone).toBe("Choose a time zone.");
      expect(errors.isProvider).toMatch(/at least one/);
      expect(Object.values(errors).join(" ")).not.toMatch(/expected string|undefined/i);
    }
  });

  it("gives a readable message for an empty project form", () => {
    const result = projectSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(Object.keys(errors).sort()).toEqual(["budgetMax", "budgetMin", "category", "description", "title"]);
      expect(Object.values(errors).join(" ")).not.toMatch(/expected string|undefined|Invalid input/i);
    }
  });
});

describe("misc", () => {
  it("lower-cases emails and enforces password length on sign-up", () => {
    expect(signUpSchema.parse({ name: "Ada", email: " Ada@Example.COM ", password: "correct horse" }).email).toBe(
      "ada@example.com",
    );
    expect(signUpSchema.safeParse({ name: "Ada", email: "ada@example.com", password: "short" }).success).toBe(false);
  });

  it("drops invalid filters instead of failing", () => {
    expect(projectFiltersSchema.parse({ q: "  logo ", category: "nope", city: "x" })).toEqual({
      q: "logo",
      category: undefined,
      city: undefined,
    });
  });

  it("validates proposals", () => {
    const ok = proposalSchema.parse({ amount: "950", durationDays: "14", message: "I can deliver this in two weeks with weekly check-ins." });
    expect(ok).toMatchObject({ amount: 95000, durationDays: 14 });
    const bad = proposalSchema.safeParse({ amount: "0", durationDays: "0", message: "short" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(Object.keys(fieldErrors(bad.error)).sort()).toEqual(["amount", "durationDays", "message"]);
  });

  it("caps and de-duplicates tag lists", () => {
    expect(parseTagList("a, A ,b;;c\n d", 3)).toEqual(["a", "b", "c"]);
  });
});
