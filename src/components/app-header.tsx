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
    <header className="sticky top-0 z-20 border-b border-[#e6dfd8] bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="text-lg font-extrabold tracking-tight text-[#ba3f0a] sm:text-xl"
        >
          twiggy genie
        </Link>

        {authenticated ? (
          <nav className="flex items-center gap-4 text-sm font-medium sm:gap-7">
            {NAV_ITEMS.map((item) => {
              const isActive = active === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={
                    isActive
                      ? "font-semibold text-[#ba3f0a]"
                      : "text-[#1a1715] transition hover:text-[#ba3f0a]"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <div className="flex items-center gap-3 text-sm font-medium">
            <Link
              href="/login"
              className="rounded-lg px-3 py-1.5 text-[#1a1715] transition hover:text-[#ba3f0a]"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-[#ba3f0a] px-4 py-2 text-white transition hover:bg-[#9a3412]"
            >
              Sign up
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
