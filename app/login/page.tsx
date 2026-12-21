import Link from "next/link";
import { LoginForm } from "@/src/components/auth-forms";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <Link href="/" className="text-sm font-semibold text-orange-600">
          ← Twiggy Genie
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-zinc-900">Log in</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Access your dietary profile, cart, and order history.
        </p>
        <div className="mt-6">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
