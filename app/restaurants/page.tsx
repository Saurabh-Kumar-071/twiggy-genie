import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/src/components/app-header";
import { RestaurantsSkeleton } from "@/src/components/loading-skeletons";
import { RestaurantsBrowser } from "@/src/components/restaurants-browser";
import { getDb } from "@/src/db";
import { searchRestaurants } from "@/src/domain/catalog";
import { getCurrentSessionUser } from "@/src/lib/auth";

async function RestaurantsLoader() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  const result = await searchRestaurants(getDb(), user, { limit: 30 });
  return (
    <RestaurantsBrowser
      city={result.city}
      initialRestaurants={result.restaurants}
    />
  );
}

export default function RestaurantsPage() {
  return (
    <>
      <AppHeader active="restaurants" authenticated />
      <Suspense fallback={<RestaurantsSkeleton />}>
        <RestaurantsLoader />
      </Suspense>
    </>
  );
}
