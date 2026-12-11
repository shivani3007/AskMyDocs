import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";

type LoginPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};

async function LoginForm({ searchParams }: LoginPageProps) {
  const { next } = await searchParams;

  return (
    <AuthForm
      mode="login"
      nextPath={typeof next === "string" ? next : undefined}
    />
  );
}

export default function LoginPage(props: LoginPageProps) {
  return (
    <Suspense fallback={<AuthFormSkeleton mode="login" />}>
      <LoginForm searchParams={props.searchParams} />
    </Suspense>
  );
}
