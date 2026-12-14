import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-black p-6">
      <div className="mb-8 text-center">
        <img src="/brand/logo-orange.svg" alt="Pineapple Autospa" className="mx-auto h-40 w-auto" />
      </div>
      <div className="w-full max-w-sm">
        {error === "no-access" && (
          <p className="mb-3 rounded-lg bg-red-100 p-3 text-sm text-red-800">This login has no access. Ask the owner.</p>
        )}
        <LoginForm />
      </div>
    </main>
  );
}
