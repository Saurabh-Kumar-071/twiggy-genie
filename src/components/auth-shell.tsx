import Link from "next/link";
import type { ReactNode } from "react";
import { VegBadge } from "@/src/components/food-badges";

interface AuthShellProps {
  mode: "login" | "signup";
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthShell({ mode, title, subtitle, children }: AuthShellProps) {
  const isLogin = mode === "login";

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-[#faf7f4]">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-5">
        <Link href="/" className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-[#1a1715]">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#ba3f0a]" />
          <span className="text-[15px] font-bold tracking-tight">
            twiggy <span className="font-medium text-[#6b625b]">genie</span>
          </span>
        </Link>

        <Link
          href={isLogin ? "/signup" : "/login"}
          className="shrink-0 whitespace-nowrap text-sm font-medium text-[#6b625b] transition hover:text-[#1a1715]"
        >
          {isLogin ? "Create account" : "Log in"}
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-5xl min-w-0 flex-1 items-center gap-8 px-4 pb-12 pt-3 sm:gap-12 sm:px-8 sm:pb-14 sm:pt-4 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16">
        <section className="min-w-0 max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8c8178]">
            Order over chat or MCP
          </p>

          <h1 className="mt-3 text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-[#1a1715] sm:text-[42px]">
            Dinner, without the back-and-forth.
          </h1>

          <p className="mt-4 max-w-md text-[15px] leading-6 text-[#6b625b]">
            Tell Genie what you feel like eating. Every diet rule, allergen check, opening
            hour, and rupee total is enforced on the server before anything enters your cart.
          </p>

          {/* Minimal product snapshot — matches the actual Genie interface */}
          <div className="mt-8 hidden rounded-2xl border border-[#e6dfd8] bg-white p-5 shadow-[0_1px_2px_rgba(26,23,21,0.03)] sm:block">
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-md bg-[#f0ece7] px-3.5 py-2 text-[13px] leading-5 text-[#1a1715]">
                Something spicy under ₹300, no peanuts.
              </p>
            </div>

            <div className="mt-3.5 space-y-2.5">
              <p className="text-[13px] leading-5 text-[#4d4640]">
                Found a safe match that arrives in time:
              </p>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[#efe9e2] bg-[#faf7f4] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <VegBadge vegType="veg" />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#1a1715]">
                      Mysore Masala Dosa
                    </p>
                    <p className="text-[12px] text-[#6b625b]">
                      ~24 min · peanut-free
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-semibold text-[#1a1715] tabular-nums">
                  ₹240
                </span>
              </div>
              <p className="text-[11px] text-[#8c8178]">
                Asks for confirmation before placing an order.
              </p>
            </div>
          </div>

          <p className="mt-6 text-xs text-[#8c8178]">
            120 kitchens · 3,000 dishes · 6 Indian cities
          </p>
        </section>

        <section className="mx-auto w-full min-w-0 max-w-[400px] rounded-2xl border border-[#e6dfd8] bg-white p-6 shadow-[0_12px_32px_rgba(26,23,21,0.05)] sm:p-8 lg:ml-auto lg:mr-0">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#1a1715]">
            {title}
          </h2>
          <p className="mt-1 text-sm text-[#6b625b]">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </section>
      </main>
    </div>
  );
}
