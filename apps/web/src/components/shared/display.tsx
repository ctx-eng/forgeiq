"use client";

import * as React from "react";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Renders an absolute UTC timestamp on the server / first paint and upgrades
 * to a relative label after mount, avoiding hydration drift.
 */
export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  const [label, setLabel] = React.useState(() => formatDateTime(iso));

  React.useEffect(() => {
    const update = () => setLabel(formatRelative(iso));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [iso]);

  return (
    <time dateTime={iso} title={formatDateTime(iso)} className={cn("tabular-nums", className)}>
      {label}
    </time>
  );
}
