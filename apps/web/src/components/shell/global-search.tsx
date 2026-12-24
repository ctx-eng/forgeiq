"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeftIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import type { SearchItem } from "@/lib/forgeiq-api/types";

const GROUP_ORDER: SearchItem["group"][] = ["Pages", "Pull requests", "Repositories", "Security findings"];

const GROUP_LIMIT: Record<SearchItem["group"], number> = {
  Pages: 8,
  "Pull requests": 6,
  Repositories: 5,
  "Security findings": 6,
};

const GROUP_ICON: Record<SearchItem["group"], string> = {
  Pages: "Navigate",
  "Pull requests": "PR",
  Repositories: "Repo",
  "Security findings": "Finding",
};

export function GlobalSearch({ items }: { items: SearchItem[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const groups = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? items.filter((item) => `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(needle))
      : items;
    return GROUP_ORDER.map((group) => ({
      group,
      items: filtered.filter((item) => item.group === group).slice(0, GROUP_LIMIT[group]),
    })).filter((entry) => entry.items.length > 0);
  }, [items, query]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="justify-start gap-2 text-xs font-normal text-muted-foreground sm:w-56"
        aria-label="Open global search"
      >
        <SearchIcon data-icon="inline-start" aria-hidden />
        <span className="hidden flex-1 text-left sm:inline">Search everything…</span>
        <span className="hidden sm:inline-flex">
          <KbdGroup>
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </span>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search ForgeIQ"
        description="Search pull requests, repositories, security findings, and pages"
        className="sm:max-w-xl"
      >
        <Command shouldFilter={false} className="rounded-none! bg-transparent! p-0">
          <CommandInput
            placeholder="Search pull requests, repositories, findings…"
            value={query}
            onValueChange={setQuery}
            aria-label="Search ForgeIQ"
          />
          <CommandList className="max-h-[26rem] p-1">
            {groups.length === 0 ? (
              <CommandEmpty>No results for “{query}”. Try a PR number, repository, or finding title.</CommandEmpty>
            ) : null}
            {groups.map(({ group, items: groupItems }) => (
              <CommandGroup
                key={group}
                heading={
                  <span className="flex items-center gap-2">
                    {group}
                    <span className="text-[10px] font-normal text-muted-foreground/80 uppercase">{GROUP_ICON[group]}</span>
                  </span>
                }
              >
                {groupItems.map((item) => (
                  <CommandItem key={item.id} value={item.id} onSelect={() => go(item.href)} className="flex-col items-start gap-0.5 py-2">
                    <span className="w-full truncate text-sm font-medium">{item.label}</span>
                    <span className="w-full truncate text-xs text-muted-foreground">{item.description}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
          <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              <span className="ml-1">navigate</span>
            </span>
            <span className="flex items-center gap-1">
              <Kbd>
                <CornerDownLeftIcon className="size-3" aria-hidden />
              </Kbd>
              <span className="ml-1">open</span>
            </span>
            <span className="flex items-center gap-1">
              <Kbd>esc</Kbd>
              <span className="ml-1">close</span>
            </span>
          </div>
        </Command>
      </CommandDialog>
    </>
  );
}
