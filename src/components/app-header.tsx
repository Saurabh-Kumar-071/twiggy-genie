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
    <header className="sticky top-0 z-20 border-b border-[#e6dfd8]/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#ba3f0a] transition hover:opacity-90 sm:text-xl"
        >
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-[#ba3f0a]"
          />
          <span>twiggy genie</span>
        </Link>

        {authenticated ? (
          <nav className="flex items-center gap-1 text-sm font-medium sm:gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = active === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={
                    isActive
                      ? "rounded-full bg-[#fff2eb] px-3.5 py-1.5 font-semibold text-[#ba3f0a] transition"
                      : "rounded-full px-3.5 py-1.5 text-[#3d3631] transition hover:bg-[#faf7f4] hover:text-[#ba3f0a]"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <Link
              href="/login"
              className="rounded-full px-4 py-1.5 text-[#1a1715] transition hover:bg-[#faf7f4] hover:text-[#ba3f0a]"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-[#ba3f0a] px-4 py-2 font-semibold text-white shadow-xs transition hover:bg-[#9a3412]"
            >
              Sign up
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
