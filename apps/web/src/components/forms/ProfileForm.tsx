"use client";

import { useActionState, useEffect, useRef } from "react";
import { saveProfileAction } from "@/app/actions/profile";
import { EMPTY_FORM } from "@/lib/form";
import { CityPicker } from "./CityPicker";
import { Field } from "./Field";
import { SubmitButton } from "./SubmitButton";

type Option = { value: string; label: string };

export function ProfileForm({
  initial,
  initialCity,
  countries,
  timezones,
  isNew,
}: {
  initial: Record<string, string>;
  initialCity: { id: string; label: string } | null;
  countries: Option[];
  timezones: string[];
  isNew: boolean;
}) {
  const [state, action] = useActionState(saveProfileAction, EMPTY_FORM);
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  const timezoneRef = useRef<HTMLSelectElement>(null);

  // Suggest the browser's time zone the first time, without overriding a choice.
  useEffect(() => {
    const select = timezoneRef.current;
    if (!select || select.value) return;
    const guess = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (guess && timezones.includes(guess)) select.value = guess;
  }, [timezones]);

  const checked = (name: string) => values[name] === "on" || values[name] === "true";

  return (
    <form action={action} className="form-grid" noValidate>
      {state.message && (
        <p className={`notice ${state.ok ? "notice-ok" : "notice-error"}`} role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      )}

      <fieldset className="form-grid">
        <legend className="field-label">What brings you to Stelink?</legend>
        <div className="form-row">
          <label className="choice">
            <input type="checkbox" name="isProvider" defaultChecked={checked("isProvider")} />
            <span>
              <b>I offer services</b>
              <span>Find projects that fit my skills.</span>
            </span>
          </label>
          <label className="choice">
            <input type="checkbox" name="isClient" defaultChecked={checked("isClient")} />
            <span>
              <b>I&apos;m hiring</b>
              <span>Post projects and find people.</span>
            </span>
          </label>
        </div>
        {errors.isProvider && (
          <span className="error" role="alert">
            {errors.isProvider}
          </span>
        )}
      </fieldset>

      <div className="form-row">
        <Field id="displayName" label="Display name" error={errors.displayName} hint="Shown publicly next to your projects.">
          {(aria) => (
            <input
              {...aria}
              name="displayName"
              className="input"
              defaultValue={values.displayName ?? ""}
              maxLength={60}
              autoComplete="name"
              required
            />
          )}
        </Field>
        <Field id="headline" label="Headline" error={errors.headline} hint="For example: Brand designer for early startups.">
          {(aria) => (
            <input {...aria} name="headline" className="input" defaultValue={values.headline ?? ""} maxLength={120} />
          )}
        </Field>
      </div>

      <div className="form-row">
        <Field key={`country-${values.country ?? ""}`} id="country" label="Country" error={errors.country}>
          {(aria) => (
            <select
              {...aria}
              name="country"
              className="select"
              defaultValue={values.country ?? ""}
              autoComplete="country"
              required
            >
              <option value="" disabled>
                Choose a country
              </option>
              {countries.map((country) => (
                <option key={country.value} value={country.value}>
                  {country.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field key={`timezone-${values.timezone ?? ""}`} id="timezone" label="Time zone" error={errors.timezone}>
          {(aria) => (
            <select
              {...aria}
              ref={timezoneRef}
              name="timezone"
              className="select"
              defaultValue={values.timezone ?? ""}
              required
            >
              <option value="" disabled>
                Choose a time zone
              </option>
              {timezones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <div className="city-field">
        <CityPicker name="cityId" label="City (optional)" initial={initialCity} />
        <span className="hint">Places you on the globe. Choosing a city also sets the country.</span>
      </div>

      <div className="form-row">
        <Field id="languages" label="Languages" error={errors.languages} hint="Separate with commas. Up to 8.">
          {(aria) => (
            <input
              {...aria}
              name="languages"
              className="input"
              defaultValue={values.languages ?? ""}
              placeholder="English, Turkish"
            />
          )}
        </Field>
        <Field id="skills" label="Skills" error={errors.skills} hint="Separate with commas. Up to 20.">
          {(aria) => (
            <input
              {...aria}
              name="skills"
              className="input"
              defaultValue={values.skills ?? ""}
              placeholder="Figma, React, Copywriting"
            />
          )}
        </Field>
      </div>

      <Field id="bio" label="About" error={errors.bio} hint="A few sentences about your work. Optional.">
        {(aria) => <textarea {...aria} name="bio" className="textarea" defaultValue={values.bio ?? ""} maxLength={2000} />}
      </Field>

      <div className="form-actions">
        <SubmitButton pendingLabel="Saving…">{isNew ? "Save and continue" : "Save profile"}</SubmitButton>
      </div>
    </form>
  );
}
