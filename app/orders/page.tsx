import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { OrdersSkeleton } from "@/src/components/loading-skeletons";
import { OrdersView } from "@/src/components/orders-view";
import { getDb } from "@/src/db";
import { listOrders } from "@/src/domain/commerce";
import { getUserPreferences } from "@/src/domain/preferences";
import { getCurrentSessionUser } from "@/src/lib/auth";

async function OrdersLoader() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  const db = getDb();
  const [orders, preferences] = await Promise.all([
    listOrders(db, user),
    getUserPreferences(db, user),
  ]);
  return <OrdersView initialOrders={orders} preferences={preferences} />;
}

export default function OrdersPage() {
  return (
    <>
      <AppHeader active="orders" authenticated />
      <Suspense fallback={<OrdersSkeleton />}>
        <OrdersLoader />
      </Suspense>
    </>
  );
}
