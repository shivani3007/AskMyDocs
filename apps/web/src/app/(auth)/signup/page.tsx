import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";

export default function SignupPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton mode="signup" />}>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
