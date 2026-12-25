import { SignupForm } from "@/src/components/auth-forms";
import { AuthShell } from "@/src/components/auth-shell";

export default function SignupPage() {
  return (
    <AuthShell
      mode="signup"
      title="Create account"
      subtitle="Pick your city now, then set diet and allergens."
    >
      <SignupForm />
    </AuthShell>
  );
}
