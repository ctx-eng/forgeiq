"use client";

import { CheckIcon, ChevronsUpDownIcon, FolderTreeIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspaceScope } from "@/components/scope-provider";
import { toneBgClass } from "@/components/shared/badges";
import { cn } from "@/lib/utils";

const STATUS_TONE = {
  healthy: "success",
  attention: "high",
  critical: "critical",
} as const;

export function RepositorySelector() {
  const { repositories, repository, setRepositoryId } = useWorkspaceScope();

  const handleSelect = (id: string | null) => {
    if (id === (repository?.id ?? null)) return;
    setRepositoryId(id);
    const next = id ? repositories.find((repo) => repo.id === id) : null;
    toast.success(next ? `Scope set to ${next.name}` : "Scope set to all repositories", {
      description: "This is a UI preference stored in your browser; data is still demo fixtures.",
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-52 gap-1.5 text-xs font-medium"
          aria-label={`Repository scope: ${repository ? repository.fullName : "All repositories"}`}
        >
          <FolderTreeIcon data-icon="inline-start" aria-hidden />
          <span className="truncate">{repository ? repository.name : "All repositories"}</span>
          <ChevronsUpDownIcon data-icon="inline-end" className="opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Repository scope</DropdownMenuLabel>
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={() => handleSelect(null)}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm">All repositories</span>
              <span className="text-xs text-muted-foreground">{repositories.length} connected</span>
            </span>
            <CheckIcon className={cn("size-4 text-primary", repository ? "opacity-0" : "opacity-100")} aria-hidden />
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {repositories.map((repo) => (
            <DropdownMenuItem key={repo.id} onSelect={() => handleSelect(repo.id)}>
              <span
                className={cn("size-2 shrink-0 rounded-full", toneBgClass[STATUS_TONE[repo.securityStatus]])}
                aria-hidden
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{repo.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {repo.openFindings} open · {repo.openPullRequests} PR{repo.openPullRequests === 1 ? "" : "s"}
                </span>
              </span>
              <CheckIcon
                className={cn("size-4 text-primary", repository?.id === repo.id ? "opacity-100" : "opacity-0")}
                aria-hidden
              />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
