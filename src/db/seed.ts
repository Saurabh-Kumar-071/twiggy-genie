import { config as loadEnv } from "dotenv";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { dishes, restaurants, users } from "@/src/db/schema";
import { DEMO_ACCOUNT_PROFILES, loadDataset } from "@/src/db/seed-loader";
import { getCityCenter } from "@/src/lib/cities";
import { hashPassword } from "@/src/lib/crypto";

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

    const demoPassword = process.env.SEED_DEMO_PASSWORD?.trim();
    if (demoPassword && demoPassword.length >= 8) {
      const passwordHash = await hashPassword(demoPassword);
      for (const profile of DEMO_ACCOUNT_PROFILES) {
        const center = getCityCenter(profile.city);
        await tx
          .insert(users)
          .values({
            id: profile.id,
            email: profile.email,
            passwordHash,
            name: profile.name,
            city: profile.city,
            address: center.defaultAddress,
            lat: center.lat,
            lng: center.lng,
            diet: profile.diet,
            allergens: profile.allergens,
            defaultBudget: profile.defaultBudget,
            isEvalUser: false,
          })
          .onConflictDoUpdate({
            target: users.email,
            set: {
              name: sql`excluded.name`,
              city: sql`excluded.city`,
              address: sql`excluded.address`,
              lat: sql`excluded.lat`,
              lng: sql`excluded.lng`,
              diet: sql`excluded.diet`,
              allergens: sql`excluded.allergens`,
              defaultBudget: sql`excluded.default_budget`,
              passwordHash: sql`excluded.password_hash`,
              updatedAt: new Date(),
            },
          });
      }
      console.log(`Seeded ${DEMO_ACCOUNT_PROFILES.length} demo accounts.`);
    } else {
      console.log("Skipped demo accounts (set SEED_DEMO_PASSWORD with >= 8 chars to seed them).");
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
