import Link from "next/link";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/src/lib/auth";

async function AuthNav() {
  const user = await getCurrentSessionUser();
  if (user) {
    return (
      <div className="flex items-center gap-3">
        <span className="text-sm text-zinc-600">
          {user.name} · <strong className="uppercase">{user.diet}</strong>
        </span>
        <Link
          href="/profile"
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
        >
          Profile
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <Link
        href="/login"
        className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
      >
        Log in
      </Link>
      <Link
        href="/signup"
        className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
      >
        Sign up
      </Link>
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <span className="inline-block rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
            Day 1 · Foundations Live
          </span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-zinc-900">
            Twiggy Genie
          </h1>
        </div>
        <Suspense fallback={<div className="h-9 w-36 rounded-lg bg-zinc-100" />}>
          <AuthNav />
        </Suspense>
      </header>

      <section className="mt-10 grid gap-6 sm:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-zinc-900">Auth & Profile Ready</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            Per-user accounts with city, delivery address, diet rules (veg, jain,
            eggetarian, nonveg), allergen blocks, and default rupee budget.
          </p>
          <p className="mt-4 text-xs font-mono text-zinc-500">
            POST /api/auth/signup · login · logout · GET/PATCH /api/profile
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-zinc-900">Eval Bearer Contract</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            Automated tests can mint isolated users at each city centre and receive a
            hashed opaque bearer token usable across API and MCP endpoints.
          </p>
          <p className="mt-4 text-xs font-mono text-zinc-500">
            POST /api/eval/token → {"{\"token\": \"...\"}"}
          </p>
        </div>
      </section>
    </main>
  );
}
