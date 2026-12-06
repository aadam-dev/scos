"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Menu } from "lucide-react";

const navigation = [
  { name: "Map", href: "/committees" },
  { name: "Events", href: "/events" },
  { name: "Impact", href: "/impact" },
  { name: "Demo", href: "/demo" },
];

export function MarketingHeader() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-line/80 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <BrandLogo size="md" />

        <nav className="hidden items-center gap-1 md:flex">
          {navigation.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className="rounded-full px-3 py-2 text-sm text-ink-2 transition-colors duration-200 hover:bg-surface hover:text-ink"
            >
              {item.name}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link href="/contact">
            <Button variant="ghost" className="text-ink-600 hover:bg-brand-50 hover:text-brand-800">
              Contact
            </Button>
          </Link>
          <Link href="/login">
            <Button className="rounded-full bg-ink text-white hover:bg-brand">Sign in</Button>
          </Link>
        </div>

        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetTrigger className="md:hidden">
            <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-72 bg-paper">
            <nav className="mt-8 flex flex-col gap-2">
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  className="rounded-md px-3 py-2 text-base font-medium text-ink-800 hover:bg-brand-50"
                >
                  {item.name}
                </Link>
              ))}
              <Link
                href="/contact"
                onClick={() => setIsOpen(false)}
                className="rounded-md px-3 py-2 text-base font-medium text-ink-800 hover:bg-brand-50"
              >
                Contact
              </Link>
              <Link href="/login" onClick={() => setIsOpen(false)} className="mt-4">
                <Button className="w-full rounded-full bg-ink text-white hover:bg-brand">Sign in</Button>
              </Link>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
