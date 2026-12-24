"use client";

import Link from "next/link";
import { Building2Icon, CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { useWorkspaceScope } from "@/components/scope-provider";
import { cn } from "@/lib/utils";

export function OrganizationSwitcher() {
  const { organizations, organization, setOrganizationId } = useWorkspaceScope();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          size="lg"
          tooltip={organization.name}
          aria-label={`Organization: ${organization.name}. Change organization`}
          className="h-11 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-[11px] font-semibold text-primary-foreground">
            {organization.initials}
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-medium">{organization.name}</span>
            <span className="truncate text-[11px] text-muted-foreground">
              {organization.plan} plan · {organization.repositoryCount} repositories
            </span>
          </span>
          <ChevronsUpDownIcon className="ml-auto group-data-[collapsible=icon]:hidden" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" className="w-64">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        <DropdownMenuGroup>
          {organizations.map((org) => (
            <DropdownMenuItem
              key={org.id}
              onSelect={() => setOrganizationId(org.id)}
              className="flex items-start gap-2 py-1.5"
            >
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-[10px] font-semibold">
                {org.initials}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{org.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {org.plan} plan · {org.repositoryCount} {org.repositoryCount === 1 ? "repository" : "repositories"}
                </span>
              </span>
              <CheckIcon
                className={cn("mt-1 size-4 shrink-0 text-primary", org.id === organization.id ? "opacity-100" : "opacity-0")}
                aria-hidden
              />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/app/settings/organization">
            <Building2Icon aria-hidden />
            Organization settings
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
