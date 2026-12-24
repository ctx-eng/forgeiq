"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { getRouteMeta } from "@/lib/navigation";
import type { NotificationItem, SearchItem } from "@/lib/forgeiq-api/types";
import { GlobalSearch } from "./global-search";
import { NotificationCenter } from "./notification-center";
import { RepositorySelector } from "./repository-selector";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

export function AppHeader({
  searchItems,
  notifications,
}: {
  searchItems: SearchItem[];
  notifications: NotificationItem[];
}) {
  const pathname = usePathname();
  const meta = getRouteMeta(pathname);

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md md:px-5">
      <SidebarTrigger className="-ml-1" aria-label="Toggle navigation sidebar" />
      <Separator orientation="vertical" className="mx-0.5 h-5! data-[orientation=vertical]:h-5" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap text-[13px]">
          <BreadcrumbItem className="hidden sm:inline-flex">
            <BreadcrumbLink asChild>
              <Link href="/app">{meta.section}</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden sm:block" />
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate">{meta.label}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex shrink-0 items-center gap-1 md:gap-1.5">
        <GlobalSearch items={searchItems} />
        <div className="hidden lg:block">
          <RepositorySelector />
        </div>
        <NotificationCenter notifications={notifications} />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
