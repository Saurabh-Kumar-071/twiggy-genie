import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { MenuSkeleton } from "@/src/components/loading-skeletons";
import { RestaurantMenuView } from "@/src/components/restaurant-menu";
import { getDb } from "@/src/db";
import { getMenu } from "@/src/domain/catalog";
import { viewCart } from "@/src/domain/commerce";
import { getCurrentSessionUser } from "@/src/lib/auth";
import { AppError } from "@/src/lib/errors";

async function MenuLoader({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  const { id } = await params;
  const db = getDb();

  let menu;
  try {
    menu = await getMenu(db, user, { restaurant_id: id });
  } catch (error) {
    if (error instanceof AppError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const cart = await viewCart(db, user);
  return <RestaurantMenuView menu={menu} initialCart={cart} />;
}

export default function RestaurantMenuPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <>
      <AppHeader active="restaurants" authenticated />
      <Suspense fallback={<MenuSkeleton />}>
        <MenuLoader params={params} />
      </Suspense>
    </>
  );
}
