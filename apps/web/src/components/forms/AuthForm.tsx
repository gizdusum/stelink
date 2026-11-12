"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signInAction, signUpAction } from "@/app/actions/auth";
import { EMPTY_FORM } from "@/lib/form";
import { Field } from "./Field";
import { SubmitButton } from "./SubmitButton";

export function AuthForm({ mode, next }: { mode: "sign-in" | "sign-up"; next?: string }) {
  const isSignUp = mode === "sign-up";
  const [state, action] = useActionState(isSignUp ? signUpAction : signInAction, EMPTY_FORM);
  const errors = state.errors ?? {};

  return (
    <form action={action} className="form-grid" noValidate>
      {state.message && (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      )}
      {next && <input type="hidden" name="next" value={next} />}
      {isSignUp && (
        <Field id="name" label="Your name" error={errors.name}>
          {(aria) => (
            <input
              {...aria}
              name="name"
              className="input"
              autoComplete="name"
              defaultValue={state.values?.name ?? ""}
              required
            />
          )}
        </Field>
      )}
      <Field id="email" label="Email" error={errors.email}>
        {(aria) => (
          <input
            {...aria}
            name="email"
            type="email"
            className="input"
            autoComplete="email"
            inputMode="email"
            defaultValue={state.values?.email ?? ""}
            required
          />
        )}
      </Field>
      <Field
        id="password"
        label="Password"
        error={errors.password}
        hint={isSignUp ? "At least 10 characters." : undefined}
      >
        {(aria) => (
          <input
            {...aria}
            name="password"
            type="password"
            className="input"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            required
          />
        )}
      </Field>
      <SubmitButton className="btn btn-primary btn-block" pendingLabel={isSignUp ? "Creating account…" : "Signing in…"}>
        {isSignUp ? "Create account" : "Sign in"}
      </SubmitButton>
      <p className="auth-switch">
        {isSignUp ? "Already have an account? " : "New to Stelink? "}
        <Link href={isSignUp ? "/sign-in" : "/sign-up"}>{isSignUp ? "Sign in" : "Create an account"}</Link>
      </p>
    </form>
  );
}
