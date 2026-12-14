"use client";
import { ActionForm } from "@/components/actions";
import { signIn } from "@/app/actions/session";

export function LoginForm() {
  return (
    <ActionForm action={signIn} className="card space-y-4">
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
      </div>
      <button className="btn btn-primary btn-lg w-full">Sign in</button>
    </ActionForm>
  );
}
