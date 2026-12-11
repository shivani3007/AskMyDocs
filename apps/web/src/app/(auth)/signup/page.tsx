import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AuthFormSkeleton } from "@/components/AuthFormSkeleton";

export default function SignupPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton mode="signup" />}>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
