import { InstallButton } from "@/components/pwa/install-button";
import Link from "next/link";
import { signIn, signInWithGoogle } from "@/actions/auth";
import { DemoSignIn } from "@/components/auth/demo-sign-in";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { knownMessage } from "@/lib/known-message";
import { personaSignInEnabled } from "@/lib/demo-personas";

type LoginPageProps = {
  searchParams: Promise<{ message?: string }>;
};

export const metadata = { title: "Sign in | SCOS" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const message = knownMessage("login", (await searchParams).message);
  const demo = personaSignInEnabled();

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink px-12 py-10 text-white lg:flex">
        <div className="kente-divider absolute inset-x-0 top-0" />
        <BrandLogo href="/" size="lg" tone="dark" />
        <div className="max-w-md">
          <p className="font-display text-5xl leading-[0.95]">Sign in to the committee you keep.</p>
          <p className="mt-5 text-base leading-relaxed text-white/70">
            {demo ? "Members sign in with Google. To look around first, open SCOS as one of the demo people. Everything they see is made up." : "Your meetings, your hours and your committee's work, in one place."}
          </p>
        </div>
        <p className="text-sm text-white/50">© {new Date().getFullYear()} SCOS</p>
      </section>

      <main className="flex items-center justify-center bg-bg px-4 py-16">
        <div className="w-full max-w-md">
          <Link href="/" className="text-sm text-ink-3 hover:text-ink">
            ← Home
          </Link>
          <h1 className="mt-6 font-display text-4xl text-ink">Sign in</h1>
          <p className="mt-2 text-sm text-ink-2">Use the Google account your chair has for you.</p>

          {message ? (
            <p role="alert" className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-ink">
              {message}
            </p>
          ) : null}

          <form action={signInWithGoogle} className="mt-8">
            <Button type="submit" size="lg" data-visit="scos.signin" data-visit-detail="Google" className="h-12 w-full rounded-full bg-ink text-white hover:bg-brand">
              Continue with Google
            </Button>
          </form>

          <details className="mt-6" open={message?.includes("password")}>
            <summary className="cursor-pointer text-sm text-ink-2">Email and password</summary>
            <form action={signIn} className="mt-4 space-y-3">
              <div>
                <Label htmlFor="signin-email">Email</Label>
                <Input id="signin-email" name="email" type="email" required className="mt-1" />
              </div>
              <div>
                <Label htmlFor="signin-password">Password</Label>
                <Input id="signin-password" name="password" type="password" required className="mt-1" />
              </div>
              <Button type="submit" variant="outline" data-visit="scos.signin" data-visit-detail="email" className="w-full rounded-full">
                Sign in
              </Button>
            </form>
          </details>

          <InstallButton className="mt-6 text-sm text-ink-2 hover:text-ink" label="Install SCOS on this device" />

          {demo ? <DemoSignIn /> : null}
        </div>
      </main>
    </div>
  );
}
