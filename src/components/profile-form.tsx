"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { PublicUserProfile } from "@/src/domain/auth";
import { SUPPORTED_CITIES } from "@/src/lib/cities";
import { DIET_VALUES, KNOWN_ALLERGENS } from "@/src/lib/validation";

const DIET_LABELS: Record<(typeof DIET_VALUES)[number], string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

export function ProfileForm({ initialUser }: { initialUser: PublicUserProfile }) {
  const router = useRouter();
  const [name, setName] = useState(initialUser.name);
  const [city, setCity] = useState(initialUser.city);
  const [address, setAddress] = useState(initialUser.address);
  const [diet, setDiet] = useState(initialUser.diet);
  const [allergens, setAllergens] = useState<string[]>(initialUser.allergens);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState(String(initialUser.default_budget));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  function addCustomAllergen() {
    const normalized = customAllergen.trim().toLowerCase().replace(/\s+/g, "_");
    if (!normalized) return;
    if (!allergens.includes(normalized)) {
      setAllergens((prev) => [...prev, normalized]);
    }
    setCustomAllergen("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);

    try {
      const parsedBudget = Number.parseInt(budget, 10);
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          default_budget: parsedBudget,
        }),
      });

      const data = (await response.json()) as {
        user?: PublicUserProfile;
        message?: string;
      };
      if (!response.ok) {
        setError(data.message ?? "Could not save profile.");
        return;
      }

      if (data.user) {
        setCity(data.user.city);
        setAddress(data.user.address);
        setDiet(data.user.diet);
        setAllergens(data.user.allergens);
        setBudget(String(data.user.default_budget));
      }
      setMessage("Profile saved.");
      router.refresh();
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const allAllergenChoices = Array.from(new Set([...KNOWN_ALLERGENS, ...allergens]));

  return (
    <form
      onSubmit={handleSave}
      className="mx-auto grid w-full max-w-6xl min-w-0 gap-5 px-4 py-6 sm:gap-6 sm:px-8 sm:py-8 lg:grid-cols-2"
    >
      {/* Left card: Profile basics */}
      <section className="min-w-0 rounded-2xl border border-[#e6dfd8] bg-white p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1a1715]">Your profile</h1>
            <p className="mt-1 text-xs text-[#6b625b]">{initialUser.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-[#dcd6cf] px-3 py-1.5 text-xs font-medium text-[#1a1715] transition hover:border-[#ba3f0a] hover:text-[#ba3f0a]"
          >
            Log out
          </button>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
              Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="profile-address" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
              Delivery address
            </label>
            <input
              id="profile-address"
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="profile-city" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
              City
            </label>
            <select
              id="profile-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
            >
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profile-budget" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
              Default budget (₹)
            </label>
            <input
              id="profile-budget"
              type="number"
              min={50}
              max={100000}
              step={1}
              required
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
            />
          </div>

          {error ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          ) : null}

          {message ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-[#15803d]">
              {message}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#ba3f0a] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#9a3412] disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save profile"}
          </button>
        </div>
      </section>

      {/* Right card: Diet & Allergens */}
      <section className="h-fit min-w-0 rounded-2xl border border-[#e6dfd8] bg-white p-5 sm:p-7">
        <h2 className="text-xl font-bold text-[#1a1715]">Diet</h2>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {DIET_VALUES.map((d) => {
            const active = diet === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDiet(d)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                  active
                    ? "border-[#ba3f0a] bg-[#fff2eb] text-[#ba3f0a]"
                    : "border-[#dcd6cf] bg-white text-[#1a1715] hover:border-[#ba3f0a]"
                }`}
              >
                {DIET_LABELS[d]}
              </button>
            );
          })}
        </div>

        <h2 className="mt-8 text-xl font-bold text-[#1a1715]">
          Allergens to avoid
        </h2>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {allAllergenChoices.map((item) => {
            const active = allergens.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleAllergen(item)}
                className={`rounded-full border px-4 py-2 text-sm font-medium capitalize transition ${
                  active
                    ? "border-[#ba3f0a] bg-[#fff2eb] text-[#ba3f0a]"
                    : "border-[#dcd6cf] bg-white text-[#1a1715] hover:border-[#ba3f0a]"
                }`}
              >
                {item.replace("_", " ")}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex min-w-0 gap-2">
          <input
            type="text"
            value={customAllergen}
            onChange={(e) => setCustomAllergen(e.target.value)}
            placeholder="Add custom allergen (e.g. sesame)"
            className="min-w-0 flex-1 rounded-xl border border-[#dcd6cf] bg-white px-3.5 py-2 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] sm:text-sm"
          />
          <button
            type="button"
            onClick={addCustomAllergen}
            className="shrink-0 rounded-xl border border-[#dcd6cf] px-4 py-2 text-sm font-medium text-[#1a1715] hover:border-[#ba3f0a] hover:text-[#ba3f0a]"
          >
            Add
          </button>
        </div>

        <p className="mt-5 text-sm text-[#6b625b]">
          Genie never adds dishes that contain these.
        </p>
      </section>
    </form>
  );
}
