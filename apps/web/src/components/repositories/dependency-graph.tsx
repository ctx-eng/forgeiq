"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { DependencyGraphEdge, DependencyGraphNode } from "@/lib/forgeiq-api/types";

const LAYER_ORDER = ["external", "platform", "core", "application", "tooling"] as const;
const LAYER_COLUMN_X: Record<string, number> = {
  external: 40,
  platform: 236,
  core: 448,
  application: 644,
  tooling: 644,
};

const VIEW_WIDTH = 800;
const NODE_WIDTH = 128;
const NODE_HEIGHT = 36;
const GAP_Y = 20;
const PAD_Y = 28;

const HEALTH_COLOR: Record<DependencyGraphNode["health"], string> = {
  healthy: "var(--success)",
  attention: "var(--warning)",
  critical: "var(--critical)",
};

const HEALTH_LABEL: Record<DependencyGraphNode["health"], string> = {
  healthy: "Healthy",
  attention: "Needs attention",
  critical: "Critical",
};

interface PositionedNode {
  node: DependencyGraphNode;
  x: number;
  y: number;
  cx: number;
  cy: number;
}

function layerLabel(layer: string): string {
  if (layer === "external") return "External";
  return layer.charAt(0).toUpperCase() + layer.slice(1);
}

export function DependencyGraph({
  nodes,
  edges,
  ariaLabel = "Interactive dependency graph",
}: {
  nodes: DependencyGraphNode[];
  edges: DependencyGraphEdge[];
  ariaLabel?: string;
}) {
  const [selectedId, setSelectedId] = React.useState<string>(
    () => nodes.find((node) => node.health === "critical")?.id ?? nodes[0]?.id ?? ""
  );

  const layout = React.useMemo(() => {
    const columns = new Map<string, DependencyGraphNode[]>();
    for (const layer of LAYER_ORDER) columns.set(layer, []);
    for (const node of nodes) {
      const layer = columns.has(node.layer) ? node.layer : "application";
      columns.get(layer)?.push(node);
    }

    const maxCount = Math.max(1, ...Array.from(columns.values()).map((list) => list.length));
    const height = Math.max(280, maxCount * NODE_HEIGHT + (maxCount - 1) * GAP_Y + PAD_Y * 2);
    const positions = new Map<string, PositionedNode>();

    for (const layer of LAYER_ORDER) {
      const list = columns.get(layer) ?? [];
      const columnHeight = list.length * NODE_HEIGHT + Math.max(0, list.length - 1) * GAP_Y;
      const startY = (height - columnHeight) / 2;
      const x = LAYER_COLUMN_X[layer] ?? 448;
      list.forEach((node, index) => {
        const y = startY + index * (NODE_HEIGHT + GAP_Y);
        positions.set(node.id, { node, x, y, cx: x + NODE_WIDTH / 2, cy: y + NODE_HEIGHT / 2 });
      });
    }

    return { positions, height, columns };
  }, [nodes]);

  const neighbors = React.useMemo(() => {
    const set = new Set<string>();
    for (const edge of edges) {
      if (edge.from === selectedId) set.add(edge.to);
      if (edge.to === selectedId) set.add(edge.from);
    }
    return set;
  }, [edges, selectedId]);

  const selected = layout.positions.get(selectedId)?.node ?? null;
  const dependencies = edges.filter((edge) => edge.from === selectedId);
  const dependents = edges.filter((edge) => edge.to === selectedId);

  if (nodes.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-3 py-8 text-center text-xs text-muted-foreground">
        No dependency graph is available for this repository.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="scrollbar-thin overflow-x-auto rounded-lg border bg-muted/15">
          <svg
            viewBox={`0 0 ${VIEW_WIDTH} ${layout.height}`}
            className="h-auto w-full min-w-[640px]"
            role="group"
            aria-label={ariaLabel}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <marker id="dg-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0 L8 4 L0 8 z" fill="var(--muted-foreground)" />
              </marker>
              <marker id="dg-arrow-active" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0 L8 4 L0 8 z" fill="var(--primary)" />
              </marker>
            </defs>

            {LAYER_ORDER.filter((layer) => (layout.columns.get(layer) ?? []).length > 0).map((layer) => (
              <text
                key={layer}
                x={(LAYER_COLUMN_X[layer] ?? 448) + NODE_WIDTH / 2}
                y={14}
                textAnchor="middle"
                className="fill-muted-foreground text-[9px] font-semibold tracking-wider uppercase"
              >
                {layerLabel(layer)}
              </text>
            ))}

            {edges.map((edge, index) => {
              const from = layout.positions.get(edge.from);
              const to = layout.positions.get(edge.to);
              if (!from || !to) return null;
              const active = edge.from === selectedId || edge.to === selectedId;
              let d: string;
              if (Math.abs(from.x - to.x) < 1) {
                d = `M ${from.x + NODE_WIDTH} ${from.cy} C ${from.x + NODE_WIDTH + 36} ${from.cy}, ${to.x + NODE_WIDTH + 36} ${to.cy}, ${to.x + NODE_WIDTH} ${to.cy + (to.y >= from.y ? 8 : -8)}`;
              } else if (from.x > to.x) {
                d = `M ${from.x} ${from.cy} C ${from.x - 40} ${from.cy}, ${to.x + NODE_WIDTH + 40} ${to.cy}, ${to.x + NODE_WIDTH} ${to.cy}`;
              } else {
                d = `M ${from.x + NODE_WIDTH} ${from.cy} C ${from.x + NODE_WIDTH + 40} ${from.cy}, ${to.x - 40} ${to.cy}, ${to.x} ${to.cy}`;
              }
              return (
                <path
                  key={`${edge.from}-${edge.to}-${edge.kind}-${index}`}
                  d={d}
                  fill="none"
                  stroke={active ? "var(--primary)" : "var(--border)"}
                  strokeWidth={active ? 1.6 : 1.1}
                  strokeOpacity={active ? 0.95 : 0.9}
                  markerEnd={active ? "url(#dg-arrow-active)" : "url(#dg-arrow)"}
                />
              );
            })}

            {Array.from(layout.positions.values()).map(({ node, x, y, cy }) => {
              const isSelected = node.id === selectedId;
              const isNeighbor = neighbors.has(node.id);
              return (
                <g
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${node.label} · ${node.kind} · ${layerLabel(node.layer)} · ${node.files} files · ${HEALTH_LABEL[node.health]}`}
                  onClick={() => setSelectedId(node.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedId(node.id);
                    }
                  }}
                  className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[2.5] [&:focus-visible>rect]:stroke-[var(--ring)]"
                  opacity={isSelected || isNeighbor || !selectedId ? 1 : 0.62}
                >
                  <rect
                    x={x}
                    y={y}
                    width={NODE_WIDTH}
                    height={NODE_HEIGHT}
                    rx={8}
                    fill={isSelected ? "var(--accent)" : "var(--card)"}
                    stroke={isSelected ? "var(--primary)" : "var(--border)"}
                    strokeWidth={isSelected ? 2 : 1}
                  />
                  <circle cx={x + 13} cy={cy} r={3.2} fill={HEALTH_COLOR[node.health]} />
                  <text x={x + 23} y={cy + 3.5} className="fill-foreground text-[10.5px] font-medium">
                    {node.label.length > 16 ? `${node.label.slice(0, 15)}…` : node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-success" aria-hidden /> Healthy
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-warning" aria-hidden /> Needs attention
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-critical" aria-hidden /> Critical
          </span>
          <span className="ml-auto hidden sm:inline">Arrows point from a package to what it depends on · select a node for details</span>
        </div>
      </div>

      <aside className="flex w-full shrink-0 flex-col gap-3 rounded-lg border bg-background/60 p-3 lg:w-64" aria-live="polite">
        {selected ? (
          <>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ backgroundColor: HEALTH_COLOR[selected.health] }} aria-hidden />
                <h3 className="truncate text-sm font-semibold" title={selected.label}>
                  {selected.label}
                </h3>
              </div>
              <div className="flex flex-wrap gap-1 text-[10px] text-muted-foreground">
                <span className="rounded-md border bg-muted/40 px-1.5 py-0.5">{selected.kind}</span>
                <span className="rounded-md border bg-muted/40 px-1.5 py-0.5">{layerLabel(selected.layer)}</span>
                <span className="rounded-md border bg-muted/40 px-1.5 py-0.5">{selected.files} files</span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{selected.detail}</p>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                Depends on ({dependencies.length})
              </span>
              {dependencies.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {dependencies.map((edge, index) => {
                    const target = layout.positions.get(edge.to)?.node;
                    if (!target) return null;
                    return (
                      <button
                        key={`${edge.to}-${index}`}
                        type="button"
                        onClick={() => setSelectedId(target.id)}
                        className={cn(
                          "rounded-md border bg-background px-1.5 py-0.5 font-mono text-[10px] transition-colors hover:border-primary/40 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        )}
                      >
                        {target.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[11px] text-muted-foreground">Leaf node — no internal dependencies.</span>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                Depended on by ({dependents.length})
              </span>
              {dependents.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {dependents.map((edge, index) => {
                    const source = layout.positions.get(edge.from)?.node;
                    if (!source) return null;
                    return (
                      <button
                        key={`${edge.from}-${index}`}
                        type="button"
                        onClick={() => setSelectedId(source.id)}
                        className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[10px] transition-colors hover:border-primary/40 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        {source.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[11px] text-muted-foreground">Nothing in this repository imports it.</span>
              )}
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Select a node to inspect its relationships.</p>
        )}
      </aside>
    </div>
  );
}
