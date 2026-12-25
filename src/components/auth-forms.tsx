"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SUPPORTED_CITIES } from "@/src/lib/cities";

interface ApiError {
  code?: string;
  message?: string;
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(data.message ?? "Could not log in. Check your email and password.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while logging in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
          placeholder="you@example.com"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
          placeholder="At least 8 characters"
        />
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-[#ba3f0a] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9a3412] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Logging in..." : "Log in"}
      </button>

      <p className="pt-1 text-center text-sm text-[#6b625b]">
        New to Twiggy Genie?{" "}
        <Link href="/signup" className="font-medium text-[#ba3f0a] hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<(typeof SUPPORTED_CITIES)[number]>("Bengaluru");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          city,
          diet: "veg",
          allergens: [],
          default_budget: 500,
        }),
      });

      const data = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(data.message ?? "Could not create account. Please check your inputs.");
        return;
      }

      router.push("/profile");
      router.refresh();
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
          Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
          placeholder="Your name"
        />
      </div>

      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
          placeholder="you@example.com"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
          placeholder="Minimum 8 characters"
        />
      </div>

      <div>
        <label htmlFor="city" className="mb-1.5 block text-sm font-medium text-[#1a1715]">
          City
        </label>
        <select
          id="city"
          value={city}
          onChange={(e) => setCity(e.target.value as (typeof SUPPORTED_CITIES)[number])}
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2.5 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 sm:py-3 sm:text-sm"
        >
          {SUPPORTED_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-[#ba3f0a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#9a3412] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Creating account..." : "Create account"}
      </button>

      <p className="text-sm text-[#6b625b]">
        Next, set your diet and allergens in your profile.{" "}
        <Link href="/login" className="font-medium text-[#ba3f0a] hover:underline">
          Already registered?
        </Link>
      </p>
    </form>
  );
}
