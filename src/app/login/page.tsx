import { redirect } from "next/navigation";
import { Suspense } from "react";
import { messages as m } from "@/i18n";
import { safeNextPath } from "@/lib/auth-paths";
import { getCurrentUser } from "@/server/auth";
import { LoginForm } from "./login-form";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{m.app.name}</h1>
        <p className="text-muted-foreground">{m.auth.intro}</p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">{m.common.loading}</p>}>
        <Login searchParams={searchParams} />
      </Suspense>
      <p className="text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}

async function Login({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  if (await getCurrentUser()) redirect(next);
  return <LoginForm next={next} linkInvalid={params.error === "link"} />;
}
