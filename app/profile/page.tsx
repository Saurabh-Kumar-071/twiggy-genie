import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ProfileForm } from "@/src/components/profile-form";
import { toPublicProfile } from "@/src/domain/auth";
import { getCurrentSessionUser } from "@/src/lib/auth";

async function ProfileLoader() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  return <ProfileForm initialUser={toPublicProfile(user)} />;
}

export default function ProfilePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <Link href="/" className="text-sm font-semibold text-orange-600">
          ← Twiggy Genie
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-zinc-900">Your profile</h1>
        <p className="mt-1 text-sm text-zinc-600">
          These safety rules are enforced by the server across API, MCP, and Genie chat.
        </p>
        <div className="mt-6">
          <Suspense fallback={<p className="text-sm text-zinc-500">Loading profile…</p>}>
            <ProfileLoader />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
