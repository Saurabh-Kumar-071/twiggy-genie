import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { ProfileSkeleton } from "@/src/components/loading-skeletons";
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
    <>
      <AppHeader active="profile" authenticated />
      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileLoader />
      </Suspense>
    </>
  );
}
