"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { DependencyGraphEdge, DependencyGraphNode } from "@/lib/forgeiq-api/types";
import { DependencyGraph } from "./dependency-graph";

interface ExplorerRepository {
  id: string;
  name: string;
  fullName: string;
  nodes: DependencyGraphNode[];
  edges: DependencyGraphEdge[];
}

export function GraphExplorer({ repositories }: { repositories: ExplorerRepository[] }) {
  const [selectedId, setSelectedId] = React.useState(repositories[0]?.id ?? "");
  const selected = repositories.find((repo) => repo.id === selectedId) ?? repositories[0];

  if (!selected) {
    return <p className="text-xs text-muted-foreground">No repository graphs are available.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Choose a repository graph">
        {repositories.map((repo) => {
          const active = repo.id === selected.id;
          return (
            <button
              key={repo.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedId(repo.id)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary/40 bg-primary/12 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              {repo.name}
              <span className="text-[10px] tabular-nums opacity-70">{repo.nodes.length}</span>
            </button>
          );
        })}
      </div>
      <DependencyGraph
        key={selected.id}
        nodes={selected.nodes}
        edges={selected.edges}
        ariaLabel={`Dependency graph for ${selected.fullName}`}
      />
    </div>
  );
}
