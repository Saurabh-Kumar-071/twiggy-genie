function SkeletonBlock({ className }: { className: string }) {
  return <div aria-hidden="true" className={`skeleton rounded-xl ${className}`} />;
}

export function ChatPageSkeleton({ includeHeader = false }: { includeHeader?: boolean }) {
  return (
    <div role="status" aria-label="Loading Twiggy Genie" className="flex min-h-dvh flex-col overflow-x-clip">
      {includeHeader ? (
        <div className="border-b border-[#e6dfd8] bg-white">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-8">
            <span className="shrink-0 whitespace-nowrap text-base font-extrabold tracking-tight text-[#ba3f0a] sm:text-xl">
              twiggy genie
            </span>
            <div className="hidden items-center gap-5 sm:flex">
              <SkeletonBlock className="h-4 w-10 rounded-full" />
              <SkeletonBlock className="h-4 w-20 rounded-full" />
              <SkeletonBlock className="h-4 w-12 rounded-full" />
              <SkeletonBlock className="h-4 w-12 rounded-full" />
            </div>
          </div>
        </div>
      ) : null}

      <div className="mx-auto grid w-full max-w-6xl min-w-0 flex-1 gap-5 px-4 py-4 sm:gap-6 sm:px-8 sm:py-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="flex min-h-[calc(100dvh-13rem)] min-w-0 flex-col justify-between rounded-2xl border border-[#e6dfd8] bg-white p-4 sm:min-h-[620px] sm:p-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#fff2eb]">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#ba3f0a]" />
              </div>
              <SkeletonBlock className="h-5 w-44 rounded-full" />
            </div>
            <SkeletonBlock className="h-10 w-3/4" />
            <SkeletonBlock className="h-4 w-2/3 rounded-full" />
            <SkeletonBlock className="h-4 w-1/2 rounded-full" />
            <div className="flex flex-wrap gap-2 pt-3">
              <SkeletonBlock className="h-9 w-44 max-w-full rounded-full" />
              <SkeletonBlock className="h-9 w-36 max-w-full rounded-full" />
              <SkeletonBlock className="h-9 w-28 max-w-full rounded-full" />
            </div>
          </div>

          <div className="mt-8 flex items-center gap-2.5">
            <SkeletonBlock className="h-12 flex-1" />
            <SkeletonBlock className="h-12 w-20" />
          </div>
        </section>

        <aside className="h-fit space-y-4 rounded-2xl border border-[#e6dfd8] bg-white p-6">
          <SkeletonBlock className="h-6 w-28" />
          <SkeletonBlock className="h-4 w-40 rounded-full" />
          <div className="space-y-3 border-y border-[#efe9e2] py-4">
            <div className="flex items-center justify-between gap-3">
              <SkeletonBlock className="h-4 w-36 rounded-full" />
              <SkeletonBlock className="h-4 w-12 rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <SkeletonBlock className="h-4 w-28 rounded-full" />
              <SkeletonBlock className="h-4 w-12 rounded-full" />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-5 w-16 rounded-full" />
            <SkeletonBlock className="h-5 w-14 rounded-full" />
          </div>
          <SkeletonBlock className="h-11 w-full" />
        </aside>
      </div>
    </div>
  );
}

export function RestaurantsSkeleton() {
  return (
    <main role="status" aria-label="Loading restaurants" className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SkeletonBlock className="h-9 w-56 max-w-full sm:w-72" />
        <SkeletonBlock className="h-10 w-full sm:w-72" />
      </div>

      <div className="mt-5 flex flex-wrap gap-2.5">
        <SkeletonBlock className="h-8 w-14 rounded-full" />
        <SkeletonBlock className="h-8 w-24 rounded-full" />
        <SkeletonBlock className="h-8 w-24 rounded-full" />
        <SkeletonBlock className="h-8 w-28 rounded-full" />
        <SkeletonBlock className="h-8 w-24 rounded-full" />
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[#e6dfd8] bg-white p-5"
          >
            <SkeletonBlock className="h-5 w-40" />
            <SkeletonBlock className="mt-2 h-4 w-24 rounded-full" />
            <div className="mt-5 flex items-center justify-between">
              <SkeletonBlock className="h-4 w-20 rounded-full" />
              <SkeletonBlock className="h-4 w-12 rounded-full" />
            </div>
            <SkeletonBlock className="mt-2 h-3 w-32 rounded-full" />
            <SkeletonBlock className="mt-5 h-10 w-full" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function MenuSkeleton() {
  return (
    <main role="status" aria-label="Loading menu" className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2.5">
          <SkeletonBlock className="h-3.5 w-28 rounded-full" />
          <SkeletonBlock className="h-9 w-52 max-w-full sm:w-56" />
          <SkeletonBlock className="h-4 w-60 max-w-full rounded-full sm:w-72" />
        </div>
        <SkeletonBlock className="h-10 w-36" />
      </div>

      <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[#e6dfd8] bg-white p-5"
          >
            <SkeletonBlock className="h-5 w-44" />
            <SkeletonBlock className="mt-2 h-3.5 w-full rounded-full" />
            <SkeletonBlock className="mt-2 h-3.5 w-16 rounded-full" />
            <div className="mt-5 flex items-center justify-between">
              <SkeletonBlock className="h-5 w-14 rounded-full" />
              <SkeletonBlock className="h-9 w-28" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

export function OrdersSkeleton() {
  return (
    <main role="status" aria-label="Loading orders" className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 sm:px-8 lg:grid-cols-2">
      <section className="rounded-2xl border border-[#e6dfd8] bg-white p-6">
        <SkeletonBlock className="h-8 w-56" />
        <SkeletonBlock className="mt-2 h-3.5 w-40 rounded-full" />
        <div className="mt-6 space-y-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3.5">
              <SkeletonBlock className="h-5 w-5 rounded-full" />
              <SkeletonBlock className="h-4 w-32 rounded-full" />
            </div>
          ))}
        </div>
        <SkeletonBlock className="mt-6 h-11 w-full" />
      </section>

      <section className="h-fit rounded-2xl border border-[#e6dfd8] bg-white p-6">
        <SkeletonBlock className="h-6 w-36" />
        <div className="mt-4 space-y-3">
          <div className="flex justify-between">
            <SkeletonBlock className="h-4 w-44 rounded-full" />
            <SkeletonBlock className="h-4 w-14 rounded-full" />
          </div>
          <div className="flex justify-between">
            <SkeletonBlock className="h-4 w-28 rounded-full" />
            <SkeletonBlock className="h-4 w-28 rounded-full" />
          </div>
        </div>
        <SkeletonBlock className="mt-8 h-5 w-28" />
        <div className="mt-3 space-y-3">
          <SkeletonBlock className="h-10 w-full" />
          <SkeletonBlock className="h-10 w-full" />
        </div>
      </section>
    </main>
  );
}

export function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Loading profile" className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 sm:px-8 lg:grid-cols-2">
      <section className="space-y-4 rounded-2xl border border-[#e6dfd8] bg-white p-7">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <SkeletonBlock className="h-7 w-36" />
            <SkeletonBlock className="h-3.5 w-44 rounded-full" />
          </div>
          <SkeletonBlock className="h-8 w-20" />
        </div>
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="space-y-1.5 pt-2">
            <SkeletonBlock className="h-3.5 w-24 rounded-full" />
            <SkeletonBlock className="h-11 w-full" />
          </div>
        ))}
        <SkeletonBlock className="mt-2 h-11 w-full" />
      </section>

      <section className="h-fit space-y-6 rounded-2xl border border-[#e6dfd8] bg-white p-7">
        <div className="space-y-3">
          <SkeletonBlock className="h-6 w-16" />
          <div className="flex flex-wrap gap-2.5">
            <SkeletonBlock className="h-9 w-16 rounded-full" />
            <SkeletonBlock className="h-9 w-16 rounded-full" />
            <SkeletonBlock className="h-9 w-28 rounded-full" />
            <SkeletonBlock className="h-9 w-24 rounded-full" />
          </div>
        </div>
        <div className="space-y-3">
          <SkeletonBlock className="h-6 w-40" />
          <div className="flex flex-wrap gap-2.5">
            <SkeletonBlock className="h-9 w-20 rounded-full" />
            <SkeletonBlock className="h-9 w-20 rounded-full" />
            <SkeletonBlock className="h-9 w-16 rounded-full" />
            <SkeletonBlock className="h-9 w-20 rounded-full" />
            <SkeletonBlock className="h-9 w-24 rounded-full" />
          </div>
        </div>
      </section>
    </div>
  );
}

export function GenieThinkingBubble() {
  return (
    <div
      role="status"
      aria-label="Genie is thinking"
      className="inline-flex items-center gap-3 rounded-2xl bg-[#f0ece7] px-4 py-3 text-sm text-[#6b625b]"
    >
      <span className="inline-flex items-center gap-1">
        <span
          className="genie-dot h-2 w-2 rounded-full bg-[#ba3f0a]"
          style={{ animationDelay: "0ms" }}
        />
        <span
          className="genie-dot h-2 w-2 rounded-full bg-[#ba3f0a]"
          style={{ animationDelay: "160ms" }}
        />
        <span
          className="genie-dot h-2 w-2 rounded-full bg-[#ba3f0a]"
          style={{ animationDelay: "320ms" }}
        />
      </span>
      <span className="font-medium text-[#6b625b]">Genie is checking…</span>
    </div>
  );
}

export function InlineSpinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  );
}
