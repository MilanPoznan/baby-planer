import { messages } from "@/i18n";

export default function Home() {
  const m = messages;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{m.app.name}</h1>
      <p className="text-lg text-muted-foreground">{m.home.tagline}</p>
      <p className="rounded-lg border bg-muted px-4 py-3 text-sm">{m.home.comingSoon}</p>
      <p className="text-xs text-muted-foreground">{m.disclaimer.short}</p>
    </main>
  );
}
