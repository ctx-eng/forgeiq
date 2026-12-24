"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2Icon, ListChecksIcon, PlugIcon, ShieldCheckIcon, SparklesIcon, UsersIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/app/settings/organization", label: "Organization", icon: Building2Icon },
  { href: "/app/settings/members", label: "Team & members", icon: UsersIcon },
  { href: "/app/settings/github", label: "GitHub", icon: PlugIcon },
  { href: "/app/settings/ai", label: "AI providers", icon: SparklesIcon },
  { href: "/app/settings/policies/review", label: "Review policy", icon: ListChecksIcon },
  { href: "/app/settings/policies/security", label: "Security policy", icon: ShieldCheckIcon },
];

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Settings sections" className="flex items-center gap-1 overflow-x-auto rounded-xl border bg-card p-1.5">
      {ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm whitespace-nowrap transition-colors",
              active
                ? "bg-primary/10 font-medium text-primary"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
