import { LoginForm } from "@/src/components/auth-forms";
import { AuthShell } from "@/src/components/auth-shell";

export default function LoginPage() {
  return (
    <AuthShell
      mode="login"
      title="Log in"
      subtitle="Pick up your chat, preferences, and cart."
    >
      <LoginForm />
    </AuthShell>
  );
}
