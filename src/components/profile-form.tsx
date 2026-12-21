"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { PublicUserProfile } from "@/src/domain/auth";
import { SUPPORTED_CITIES } from "@/src/lib/cities";
import { DIET_VALUES, KNOWN_ALLERGENS } from "@/src/lib/validation";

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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
        <div>
          <p className="text-sm text-zinc-500">{initialUser.email}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Coordinates: {initialUser.lat.toFixed(4)}, {initialUser.lng.toFixed(4)}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          Log out
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-name" className="mb-1 block text-sm font-medium text-zinc-800">
              Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
            />
          </div>

          <div>
            <label htmlFor="profile-city" className="mb-1 block text-sm font-medium text-zinc-800">
              City
            </label>
            <select
              id="profile-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
            >
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="profile-address" className="mb-1 block text-sm font-medium text-zinc-800">
            Delivery address
          </label>
          <input
            id="profile-address"
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-diet" className="mb-1 block text-sm font-medium text-zinc-800">
              Diet rule (enforced in code)
            </label>
            <select
              id="profile-diet"
              value={diet}
              onChange={(e) => setDiet(e.target.value as PublicUserProfile["diet"])}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
            >
              {DIET_VALUES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profile-budget" className="mb-1 block text-sm font-medium text-zinc-800">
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
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
            />
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 block text-sm font-medium text-zinc-800">
            Blocked allergens (enforced in code)
          </legend>
          <div className="flex flex-wrap gap-2">
            {allAllergenChoices.map((item) => {
              const active = allergens.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleAllergen(item)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "border-orange-600 bg-orange-600 text-white"
                      : "border-zinc-300 bg-white text-zinc-700 hover:border-orange-400"
                  }`}
                >
                  {item.replace("_", " ")}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={customAllergen}
              onChange={(e) => setCustomAllergen(e.target.value)}
              placeholder="Add custom allergen (e.g. sesame)"
              className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
            />
            <button
              type="button"
              onClick={addCustomAllergen}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            >
              Add
            </button>
          </div>
        </fieldset>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {message ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {message}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save profile"}
        </button>
      </form>
    </div>
  );
}
