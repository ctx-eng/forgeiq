"use client";

import * as React from "react";
import Link from "next/link";
import {
  BadgeCheckIcon,
  BellIcon,
  RefreshCwIcon,
  ScanSearchIcon,
  ShieldAlertIcon,
  CheckCheckIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { TimeAgo } from "@/components/shared/display";
import type { NotificationItem } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

const KIND_ICON = {
  critical: ShieldAlertIcon,
  approval: BadgeCheckIcon,
  review: ScanSearchIcon,
  sync: RefreshCwIcon,
} as const;

const KIND_TONE = {
  critical: "bg-critical/10 text-critical",
  approval: "bg-primary/10 text-primary",
  review: "bg-info/10 text-info",
  sync: "bg-muted text-muted-foreground",
} as const;

export function NotificationCenter({ notifications }: { notifications: NotificationItem[] }) {
  const [items, setItems] = React.useState(notifications);
  const [open, setOpen] = React.useState(false);
  const unread = items.filter((item) => !item.read).length;

  const markAllRead = () => {
    setItems((prev) => prev.map((item) => ({ ...item, read: true })));
  };

  const markRead = (id: string) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Notifications${unread > 0 ? `, ${unread} unread` : ""}`} className="relative">
          <BellIcon className="size-4" aria-hidden />
          {unread > 0 ? (
            <span className="absolute top-1 right-1 flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-critical opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-critical" />
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] gap-0 p-0">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Notifications</h2>
            {unread > 0 ? (
              <span className="tone tone-critical inline-flex h-5 min-w-5 items-center justify-center rounded-full border px-1.5 text-[11px] font-medium">
                {unread}
              </span>
            ) : null}
          </div>
          <Button variant="ghost" size="xs" onClick={markAllRead} disabled={unread === 0}>
            <CheckCheckIcon data-icon="inline-start" aria-hidden />
            Mark all read
          </Button>
        </div>
        {items.length === 0 ? (
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BellIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>No notifications</EmptyTitle>
              <EmptyDescription>Findings, approvals, and review events will appear here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="scrollbar-thin max-h-[22rem] overflow-y-auto">
            {items.map((item) => {
              const Icon = KIND_ICON[item.kind];
              return (
                <li key={item.id} className="border-b last:border-b-0">
                  <Link
                    href={item.href}
                    onClick={() => markRead(item.id)}
                    className={cn(
                      "flex gap-2.5 px-3 py-2.5 outline-none transition-colors hover:bg-accent/60 focus-visible:bg-accent/60",
                      !item.read && "bg-accent/25"
                    )}
                  >
                    <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", KIND_TONE[item.kind])}>
                      <Icon className="size-3.5" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-start gap-2">
                        <span className={cn("min-w-0 flex-1 text-sm leading-snug", !item.read ? "font-medium" : "text-muted-foreground")}>
                          {item.title}
                        </span>
                        {!item.read ? <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
                      </span>
                      <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.body}</span>
                      <TimeAgo iso={item.at} className="text-[11px] text-muted-foreground" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t px-3 py-2 text-center">
          <Link href="/app/analytics/audit" onClick={() => setOpen(false)} className="text-xs font-medium text-primary hover:underline">
            View activity &amp; audit logs
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
