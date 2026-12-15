import Link from "next/link";
import { Inbox, Link2, ShieldCheck } from "lucide-react";
import { DemoButton } from "@/components/auth/demo-button";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

const FEATURES = [
  {
    icon: Link2,
    title: "One link per business",
    body: "Customers rate and comment without creating an account.",
  },
  {
    icon: Inbox,
    title: "A shared inbox",
    body: "Filter by rating and status, leave internal notes, flag the bad ones.",
  },
  {
    icon: ShieldCheck,
    title: "Isolated by design",
    body: "Every workspace is walled off in the database with Row Level Security.",
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonVariants()}>
            Start free
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-16">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Every customer review, in one inbox your team actually reads.
        </h1>
        <p className="mt-4 max-w-xl text-lg text-muted-foreground text-pretty">
          ReviewDesk gives each of your businesses a review link, collects ratings and comments, and
          puts them in a shared inbox with notes and status tracking.
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          The demo signs you in to a sample workspace in one click. It resets every night.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/signup" className={buttonVariants({ size: "lg" })}>
            Create a free workspace
          </Link>
          <DemoButton size="lg" variant="outline" label="Try the live demo" />
        </div>

        <ul className="mt-16 grid gap-6 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-xl border bg-card p-5">
              <Icon className="mb-3 size-5 text-primary" aria-hidden />
              <h2 className="font-medium">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
