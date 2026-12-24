"use client";

import * as React from "react";
import { RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SyncAlertsButton({ size = "sm" }: { size?: "sm" | "xs" }) {
  const [sync, setSync] = React.useState(false);
  const timer = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const trigger = () => {
    if (sync) return;
    setSync(true);
    // A real sync uses the GitHub App installation token server-side; demo mode never fakes a completed sync.
    timer.current = window.setTimeout(() => {
      setSync(false);
      toast.info("Demo mode: security sync not started", {
        description:
          "Running syncRepositorySecurityAlerts requires GitHub App credentials on the ForgeIQ worker. No provider was contacted.",
      });
    }, 800);
  };

  return (
    <Button size={size} variant="outline" onClick={trigger} disabled={sync} aria-busy={sync}>
      <RefreshCwIcon data-icon="inline-start" className={cn(sync && "animate-spin")} aria-hidden />
      {sync ? "Syncing…" : "Sync alerts"}
    </Button>
  );
}
