export function VegBadge({
  vegType,
  size = "sm",
}: {
  vegType: "veg" | "egg" | "nonveg";
  size?: "sm" | "md";
}) {
  const palette =
    vegType === "veg"
      ? { border: "border-[#15803d]", dot: "bg-[#15803d]", label: "Vegetarian" }
      : vegType === "egg"
        ? { border: "border-[#b45309]", dot: "bg-[#b45309]", label: "Contains egg" }
        : { border: "border-[#b91c1c]", dot: "bg-[#b91c1c]", label: "Non-vegetarian" };

  const outer = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  const inner = size === "md" ? "h-2 w-2" : "h-1.5 w-1.5";

  return (
    <span
      title={palette.label}
      aria-label={palette.label}
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] border ${outer} ${palette.border}`}
    >
      <span className={`rounded-full ${inner} ${palette.dot}`} />
    </span>
  );
}

export function SpiceLabel({ level }: { level: number }) {
  if (level <= 0) {
    return <span className="text-[#6b625b]">Mild</span>;
  }
  if (level <= 2) {
    return <span className="text-[#92400e]">Light spice</span>;
  }
  if (level === 3) {
    return <span className="text-[#ba3f0a]">Medium spice</span>;
  }
  if (level === 4) {
    return <span className="font-medium text-[#ba3f0a]">Spicy</span>;
  }
  return <span className="font-medium text-[#991b1b]">Extra spicy</span>;
}

export function RatingBadge({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#faf7f4] px-2.5 py-0.5 text-xs font-semibold text-[#1a1715] ring-1 ring-inset ring-[#e6dfd8] tabular-nums">
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="#d97706"
        aria-hidden="true"
      >
        <path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 7.1-1.01L12 2z" />
      </svg>
      {rating.toFixed(1)}
    </span>
  );
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case "PLACED":
      return "Placed";
    case "ACCEPTED":
      return "Accepted";
    case "PREPARING":
      return "Preparing";
    case "OUT_FOR_DELIVERY":
      return "Out for delivery";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

export interface CuisineTheme {
  gradient: string;
  emoji: string;
  tagline: string;
}

export function getCuisineTheme(cuisine: string): CuisineTheme {
  switch (cuisine.trim().toLowerCase()) {
    case "south indian":
      return {
        gradient: "from-[#eef7ec] via-[#f6f8f1] to-[#fbf7ef]",
        emoji: "🥘",
        tagline: "Crisp & comforting",
      };
    case "north indian":
      return {
        gradient: "from-[#fdf1df] via-[#fcf5ea] to-[#fbf7f2]",
        emoji: "🍛",
        tagline: "Rich & aromatic",
      };
    case "chinese":
      return {
        gradient: "from-[#fcebe6] via-[#fbf2ee] to-[#faf6f3]",
        emoji: "🍜",
        tagline: "Wok-tossed & fiery",
      };
    case "biryani":
      return {
        gradient: "from-[#fbf0d6] via-[#fbf5e6] to-[#faf7f2]",
        emoji: "🍲",
        tagline: "Slow-cooked dum",
      };
    case "street food":
      return {
        gradient: "from-[#fdecd9] via-[#fcf3e8] to-[#faf7f3]",
        emoji: "🥟",
        tagline: "Tangy & bold",
      };
    case "healthy":
      return {
        gradient: "from-[#e9f5ee] via-[#f2f9f5] to-[#f8fbf9]",
        emoji: "🥗",
        tagline: "Fresh & light",
      };
    case "desserts":
      return {
        gradient: "from-[#fae9ef] via-[#fcf2f5] to-[#faf7f8]",
        emoji: "🍨",
        tagline: "Sweet & warm",
      };
    case "seafood":
      return {
        gradient: "from-[#e6f3f6] via-[#f1f8fa] to-[#f7fbfc]",
        emoji: "🍤",
        tagline: "Coastal & zesty",
      };
    default:
      return {
        gradient: "from-[#f6efe8] via-[#faf6f2] to-[#fbf9f6]",
        emoji: "🍽️",
        tagline: "Freshly made",
      };
  }
}
