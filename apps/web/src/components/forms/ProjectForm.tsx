"use client";

import { CATEGORY_LABELS, PROJECT_CATEGORIES } from "@stelink/shared";
import { useActionState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form";
import { Field } from "./Field";
import { SubmitButton } from "./SubmitButton";

type Action = (previous: FormState, data: FormData) => Promise<FormState>;

export function ProjectForm({
  action,
  initial,
  mode,
  minDate,
}: {
  action: Action;
  initial: Record<string, string>;
  mode: "create" | "edit";
  minDate: string;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  const values = state.values ?? initial;
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="form-grid" noValidate>
      {state.message && (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      )}

      <Field id="title" label="Project title" error={errors.title} hint="Say what you need in one line.">
        {(aria) => (
          <input
            {...aria}
            name="title"
            className="input"
            defaultValue={values.title ?? ""}
            maxLength={120}
            placeholder="Redesign our five page marketing site"
            required
          />
        )}
      </Field>

      <div className="form-row">
        <Field key={`category-${values.category ?? ""}`} id="category" label="Category" error={errors.category}>
          {(aria) => (
            <select
              {...aria}
              name="category"
              className="select"
              defaultValue={values.category ?? ""}
              required
            >
              <option value="" disabled>
                Choose a category
              </option>
              {PROJECT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="deadline" label="Deadline" error={errors.deadline} hint="Optional. Leave empty if flexible.">
          {(aria) => (
            <input
              {...aria}
              name="deadline"
              type="date"
              className="input"
              min={minDate}
              defaultValue={values.deadline ?? ""}
            />
          )}
        </Field>
      </div>

      <Field
        id="description"
        label="The brief"
        error={errors.description}
        hint="What should be delivered, and how will you know it is done?"
      >
        {(aria) => (
          <textarea
            {...aria}
            name="description"
            className="textarea"
            defaultValue={values.description ?? ""}
            maxLength={5000}
            rows={8}
            required
          />
        )}
      </Field>

      <div className="form-row">
        <Field id="budgetMin" label="Budget from (USD)" error={errors.budgetMin}>
          {(aria) => (
            <input
              {...aria}
              name="budgetMin"
              className="input mono"
              inputMode="decimal"
              defaultValue={values.budgetMin ?? ""}
              placeholder="500"
              required
            />
          )}
        </Field>
        <Field id="budgetMax" label="Budget to (USD)" error={errors.budgetMax} hint="Use the same number for a fixed price.">
          {(aria) => (
            <input
              {...aria}
              name="budgetMax"
              className="input mono"
              inputMode="decimal"
              defaultValue={values.budgetMax ?? ""}
              placeholder="1500"
              required
            />
          )}
        </Field>
      </div>

      <Field id="skills" label="Skills needed" error={errors.skills} hint="Separate with commas. Up to 12.">
        {(aria) => (
          <input
            {...aria}
            name="skills"
            className="input"
            defaultValue={values.skills ?? ""}
            placeholder="Figma, Webflow, Copywriting"
          />
        )}
      </Field>

      <label className="choice">
        <input
          type="checkbox"
          name="remoteOk"
          defaultChecked={values.remoteOk === undefined ? true : values.remoteOk === "on" || values.remoteOk === "true"}
        />
        <span>
          <b>Remote is fine</b>
          <span>People from any country can take this on.</span>
        </span>
      </label>

      <div className="form-actions">
        {mode === "create" ? (
          <>
            <SubmitButton name="intent" value="publish" pendingLabel="Publishing…">
              Publish project
            </SubmitButton>
            <SubmitButton name="intent" value="draft" className="btn btn-ghost" pendingLabel="Saving…">
              Save as draft
            </SubmitButton>
          </>
        ) : (
          <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
        )}
      </div>
    </form>
  );
}
