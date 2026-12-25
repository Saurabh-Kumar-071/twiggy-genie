import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { LoginForm } from "@/src/components/auth-forms";
import { AuthShell } from "@/src/components/auth-shell";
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
    <AuthShell
      mode="login"
      title="Log in"
      subtitle="Pick up your chat, preferences, and cart."
    >
      <LoginForm />
    </AuthShell>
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
