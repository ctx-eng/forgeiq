"use client";

import * as React from "react";
import { ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GitHubMark } from "@/components/shell/logo";
import { cn } from "@/lib/utils";

export function ReviewHeaderActions({ htmlUrl, prNumber }: { htmlUrl: string; prNumber: number }) {
  const [refreshing, setRefreshing] = React.useState(false);
  const timer = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    // A real refresh enqueues a worker job; demo mode never fakes a completed run.
    timer.current = window.setTimeout(() => {
      setRefreshing(false);
      toast.info("Demo mode: refresh request not sent", {
        description: `Re-running the AI review for PR #${prNumber} requires the ForgeIQ worker queue. The existing snapshot is unchanged.`,
      });
    }, 900);
  };

  return (
    <>
      <Button variant="outline" size="sm" asChild>
        <a href={htmlUrl} target="_blank" rel="noopener noreferrer">
          <GitHubMark data-icon="inline-start" aria-hidden />
          Open in GitHub
          <ExternalLinkIcon data-icon="inline-end" aria-hidden />
        </a>
      </Button>
      <Button size="sm" variant="outline" onClick={refresh} disabled={refreshing} aria-busy={refreshing}>
        <RefreshCwIcon data-icon="inline-start" className={cn(refreshing && "animate-spin")} aria-hidden />
        {refreshing ? "Refreshing…" : "Refresh review"}
      </Button>
    </>
  );
}
