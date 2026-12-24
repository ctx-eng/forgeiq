"use client";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { WorkspaceScopeProvider } from "@/components/scope-provider";
import type { NavCountKey } from "@/lib/navigation";
import type { NotificationItem, SearchItem } from "@/lib/forgeiq-api/types";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";

interface ShellOrganization {
  id: string;
  name: string;
  plan: string;
  initials: string;
  repositoryCount: number;
}

interface ShellRepository {
  id: string;
  name: string;
  fullName: string;
  openFindings: number;
  openPullRequests: number;
  securityStatus: "healthy" | "attention" | "critical";
}

export function AppShell({
  organizations,
  repositories,
  counts,
  searchItems,
  notifications,
  children,
}: {
  organizations: ShellOrganization[];
  repositories: ShellRepository[];
  counts: Record<NavCountKey, number>;
  searchItems: SearchItem[];
  notifications: NotificationItem[];
  children: React.ReactNode;
}) {
  return (
    <WorkspaceScopeProvider organizations={organizations} repositories={repositories}>
      <SidebarProvider>
        <AppSidebar counts={counts} />
        <SidebarInset className="min-w-0">
          <AppHeader searchItems={searchItems} notifications={notifications} />
          <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-5 px-4 py-5 md:px-6 md:py-6 lg:px-8">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </WorkspaceScopeProvider>
  );
}
