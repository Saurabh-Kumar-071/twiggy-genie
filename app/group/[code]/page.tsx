import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { GroupOrderView } from "@/src/components/group-order-view";
import { OrdersSkeleton } from "@/src/components/loading-skeletons";
import { getDb } from "@/src/db";
import { getGroupOrder } from "@/src/domain/group-orders";
import { getCurrentSessionUser } from "@/src/lib/auth";
import { AppError } from "@/src/lib/errors";

async function GroupLoader({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const viewer = await getCurrentSessionUser();
  // Opt out of runtime prerendering before getGroupOrder reads `new Date()` for logged-out visitors.
  await io();

  let group;
  try {
    group = await getGroupOrder(getDb(), code, viewer);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  return (
    <>
      <AppHeader authenticated={Boolean(viewer)} />
      <GroupOrderView
        initialGroup={group}
        initialParticipantName={viewer?.name}
      />
    </>
  );
}

export default function GroupOrderPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<OrdersSkeleton />}>
      <GroupLoader params={params} />
    </Suspense>
  );
}
