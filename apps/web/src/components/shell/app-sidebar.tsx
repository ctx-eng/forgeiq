"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RocketIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { NAV_SECTIONS, type NavCountKey } from "@/lib/navigation";
import { DemoBadge } from "@/components/shared/page";
import { ForgeLogo } from "./logo";
import { NavIcon } from "./nav-icons";
import { OrganizationSwitcher } from "./org-switcher";

function isItemActive(pathname: string, href: string, exact?: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({ counts }: { counts: Record<NavCountKey, number> }) {
  const pathname = usePathname();

  return (
    <Sidebar collapsible="icon" className="border-sidebar-border">
      <SidebarHeader className="gap-2 px-2 pt-2">
        <Link
          href="/app"
          className="flex h-10 items-center gap-2.5 rounded-md px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:justify-center"
          aria-label="ForgeIQ dashboard"
        >
          <ForgeLogo className="group-data-[collapsible=icon]:[&>span]:hidden" />
        </Link>
        <OrganizationSwitcher />
      </SidebarHeader>
      <SidebarSeparator className="mx-0" />
      <SidebarContent className="scrollbar-thin gap-0 px-0">
        {NAV_SECTIONS.map((section) => (
          <SidebarGroup key={section.id} className="py-1.5">
            <SidebarGroupLabel className="text-[10px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
              {section.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) => {
                  const active = isItemActive(pathname, item.href, item.exact);
                  const count = item.countKey ? counts[item.countKey] : undefined;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link href={item.href} aria-current={active ? "page" : undefined}>
                          <NavIcon name={item.icon} />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                      {count !== undefined && count > 0 ? (
                        <SidebarMenuBadge className="text-[10px] font-medium tabular-nums text-muted-foreground">
                          {count}
                        </SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarSeparator className="mx-0" />
      <SidebarFooter className="gap-2 p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Setup guide">
              <Link href="/onboarding">
                <RocketIcon aria-hidden />
                <span>Setup guide</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed bg-background/60 px-2.5 py-2 group-data-[collapsible=icon]:hidden">
          <DemoBadge />
          <span className="text-[10px] text-muted-foreground tabular-nums">v0.2.4</span>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
