import { config as loadEnv } from "dotenv";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { dishes, restaurants } from "@/src/db/schema";
import { loadDataset } from "@/src/db/seed-loader";

loadEnv({ path: ".env.local" });
loadEnv();

const DISH_BATCH_SIZE = 250;

async function main(): Promise<void> {
  const { restaurants: restaurantRows, dishes: dishRows } = await loadDataset();
  const db = getDb();

  console.log(`Seeding ${restaurantRows.length} restaurants and ${dishRows.length} dishes...`);

  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });

    for (let i = 0; i < dishRows.length; i += DISH_BATCH_SIZE) {
      const batch = dishRows.slice(i, i + DISH_BATCH_SIZE);
      await tx
        .insert(dishes)
        .values(batch)
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            vegType: sql`excluded.veg_type`,
            jainFriendly: sql`excluded.jain_friendly`,
            spiceLevel: sql`excluded.spice_level`,
            allergens: sql`excluded.allergens`,
            price: sql`excluded.price`,
            prepMinutes: sql`excluded.prep_minutes`,
            rating: sql`excluded.rating`,
          },
        });
    }
  });

  console.log("Seed complete.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
