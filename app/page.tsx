import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { LoginForm } from "@/src/components/auth-forms";
import { GenieChat } from "@/src/components/genie-chat";
import { ChatPageSkeleton } from "@/src/components/loading-skeletons";
import { getDb } from "@/src/db";
import { toPublicProfile } from "@/src/domain/auth";
import { viewCart } from "@/src/domain/commerce";
import { getUserPreferences } from "@/src/domain/preferences";
import { getContextualSuggestions } from "@/src/domain/suggestions";
import { getCurrentSessionUser } from "@/src/lib/auth";

function AuthLanding() {
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-6xl items-center gap-8 px-5 py-10 sm:px-8 lg:grid-cols-2">
      <section className="flex min-h-[380px] flex-col justify-center rounded-3xl bg-[#ba3f0a] p-10 text-white sm:min-h-[520px] sm:p-14">
        <p className="text-sm font-bold tracking-wide text-white/85">twiggy genie</p>
        <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
          Tell Genie what you&apos;re craving
        </h1>
        <p className="mt-4 text-base text-white/90 sm:text-lg">
          &ldquo;Something spicy under ₹300, no peanuts.&rdquo;
        </p>
      </section>

      <section className="mx-auto w-full max-w-md rounded-2xl border border-[#e6dfd8] bg-white p-8 shadow-sm">
        <h2 className="text-2xl font-bold text-[#1a1715]">Log in</h2>
        <div className="mt-6">
          <LoginForm />
        </div>
      </section>
    </main>
  );
}

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return <AuthLanding />;
  }

  const params = await searchParams;
  const db = getDb();
  const [cart, preferences, suggestions] = await Promise.all([
    viewCart(db, user),
    getUserPreferences(db, user),
    getContextualSuggestions(db, user),
  ]);

  return (
    <>
      <AppHeader active="chat" authenticated />
      <GenieChat
        user={toPublicProfile(user)}
        initialCart={cart}
        initialPreferences={preferences}
        initialSuggestions={suggestions}
        initialPrompt={typeof params.prompt === "string" ? params.prompt : undefined}
      />
    </>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  return (
    <Suspense fallback={<ChatPageSkeleton includeHeader />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
