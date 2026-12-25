import Link from "next/link";

export type NavSection = "chat" | "restaurants" | "orders" | "profile";

interface AppHeaderProps {
  active?: NavSection;
  authenticated?: boolean;
}

const NAV_ITEMS: { key: NavSection; label: string; href: string }[] = [
  { key: "chat", label: "Chat", href: "/" },
  { key: "restaurants", label: "Restaurants", href: "/restaurants" },
  { key: "orders", label: "Orders", href: "/orders" },
  { key: "profile", label: "Profile", href: "/profile" },
];

export function AppHeader({ active, authenticated = true }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 w-full border-b border-[#e6dfd8]/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-base font-extrabold tracking-tight text-[#ba3f0a] transition hover:opacity-90 sm:text-xl"
        >
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#ba3f0a]"
          />
          <span>twiggy genie</span>
        </Link>

        {authenticated ? (
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 text-sm font-medium sm:flex sm:gap-2"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = active === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={
                    isActive
                      ? "whitespace-nowrap rounded-full bg-[#fff2eb] px-3.5 py-1.5 font-semibold text-[#ba3f0a] transition"
                      : "whitespace-nowrap rounded-full px-3.5 py-1.5 text-[#3d3631] transition hover:bg-[#faf7f4] hover:text-[#ba3f0a]"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <div className="flex shrink-0 items-center gap-2 text-sm font-medium sm:gap-2.5">
            <Link
              href="/login"
              className="whitespace-nowrap rounded-full px-3 py-1.5 text-[#1a1715] transition hover:bg-[#faf7f4] hover:text-[#ba3f0a] sm:px-4"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="whitespace-nowrap rounded-full bg-[#ba3f0a] px-3.5 py-1.5 font-semibold text-white shadow-xs transition hover:bg-[#9a3412] sm:px-4 sm:py-2"
            >
              Sign up
            </Link>
          </div>
        )}
      </div>

      {authenticated ? (
        <nav
          aria-label="Mobile navigation"
          className="grid grid-cols-4 gap-1 border-t border-[#efe9e2]/80 px-2 py-1.5 text-center text-xs font-medium sm:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = active === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={
                  isActive
                    ? "truncate rounded-lg bg-[#fff2eb] px-2 py-1.5 font-semibold text-[#ba3f0a]"
                    : "truncate rounded-lg px-2 py-1.5 text-[#3d3631] hover:bg-[#faf7f4]"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </header>
  );
}
