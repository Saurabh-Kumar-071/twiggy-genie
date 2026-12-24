import { SignupForm } from "@/src/components/auth-forms";

export default function SignupPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-12">
      <div className="rounded-2xl border border-[#e6dfd8] bg-white p-8 shadow-sm">
        <p className="text-sm font-extrabold text-[#ba3f0a]">twiggy genie</p>
        <h1 className="mt-3 text-2xl font-bold text-[#1a1715]">
          Create your account
        </h1>
        <div className="mt-6">
          <SignupForm />
        </div>
      </div>
    </main>
  );
}
