"use client";

import * as React from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  FindingComment,
  FindingResolution,
  PRReviewDetail,
  ReviewFinding,
} from "@/lib/forgeiq-api/types";
import { AssistantPanel } from "./assistant-panel";
import { DiffViewer, type ViewMode } from "./diff-viewer";
import { FileTree } from "./file-tree";
import { FindingsPanel } from "./findings-panel";

const SEVERITY_WEIGHT = { critical: 5, high: 4, medium: 3, low: 2, info: 1 } as const;

export function ReviewWorkspace({ detail }: { detail: PRReviewDetail }) {
  const { pullRequest: pr, run } = detail;

  const initialFinding = React.useMemo(() => {
    const sorted = [...run.findings].sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]);
    return sorted[0] ?? null;
  }, [run.findings]);

  const initialPath = React.useMemo(() => {
    if (initialFinding && run.files.some((file) => file.path === initialFinding.path)) return initialFinding.path;
    return run.files[0]?.path ?? "";
  }, [initialFinding, run.files]);

  const [selectedFindingId, setSelectedFindingId] = React.useState<string | null>(initialFinding?.id ?? null);
  const [selectedPath, setSelectedPath] = React.useState<string>(initialPath);
  const [view, setView] = React.useState<ViewMode>("unified");
  const [activeTab, setActiveTab] = React.useState<"findings" | "assistant">("findings");
  const [scrollRequest, setScrollRequest] = React.useState(0);
  const [resolutionById, setResolutionById] = React.useState<Record<string, FindingResolution>>(() =>
    Object.fromEntries(run.findings.map((finding) => [finding.id, finding.resolution]))
  );
  const [commentsById, setCommentsById] = React.useState<Record<string, FindingComment[]>>(() =>
    Object.fromEntries(run.findings.map((finding) => [finding.id, finding.comments]))
  );

  const selectedFinding: ReviewFinding | null =
    run.findings.find((finding) => finding.id === selectedFindingId) ?? null;
  const selectedFile = run.files.find((file) => file.path === selectedPath) ?? run.files[0] ?? null;

  const selectFinding = (findingId: string) => {
    const finding = run.findings.find((entry) => entry.id === findingId);
    if (!finding) return;
    setSelectedFindingId(findingId);
    if (finding.path !== selectedPath && run.files.some((file) => file.path === finding.path)) {
      setSelectedPath(finding.path);
    }
    setScrollRequest((value) => value + 1);
  };

  const selectFile = (path: string) => {
    setSelectedPath(path);
  };

  const resolveFinding = (findingId: string) => {
    setResolutionById((prev) => ({ ...prev, [findingId]: "resolved" }));
    toast.success("Finding marked resolved", {
      description: "Demo mode: this state is kept in the browser session only. No findings store was updated.",
    });
  };

  const reopenFinding = (findingId: string) => {
    setResolutionById((prev) => ({ ...prev, [findingId]: "open" }));
    toast.message("Finding reopened in this demo session", {
      description: "No backend mutation was sent.",
    });
  };

  const dismissFinding = (findingId: string, reason: string, note: string) => {
    setResolutionById((prev) => ({ ...prev, [findingId]: "dismissed" }));
    toast.info("Finding dismissed for this demo session", {
      description: `${reason}${note ? ` — ${note}` : ""}. The dismissal was not written to the audit log.`,
    });
  };

  const addComment = (findingId: string, body: string) => {
    setCommentsById((prev) => ({
      ...prev,
      [findingId]: [
        ...(prev[findingId] ?? []),
        {
          id: `local-comment-${Date.now()}`,
          author: "Maya Chen",
          body,
          at: new Date().toISOString(),
        },
      ],
    }));
    toast.success("Comment added for this session", {
      description: "Demo mode: comments are not posted back to GitHub.",
    });
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="flex h-[600px] flex-col gap-0 overflow-hidden py-0 lg:h-[720px] xl:h-[800px]">
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)]">
          <aside className="flex max-h-56 min-h-0 flex-col border-b md:max-h-none md:border-r md:border-b-0">
            <FileTree
              files={run.files}
              findings={run.findings}
              resolutionById={resolutionById}
              selectedPath={selectedFile?.path ?? ""}
              onSelect={selectFile}
            />
          </aside>
          <DiffViewer
            file={selectedFile}
            findings={run.findings}
            resolutionById={resolutionById}
            selectedFindingId={selectedFindingId}
            onSelectFinding={selectFinding}
            view={view}
            onViewChange={setView}
            scrollRequest={scrollRequest}
          />
        </div>
      </Card>

      <Card className="flex h-[680px] flex-col gap-0 overflow-hidden py-0 xl:h-[800px]">
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value === "findings" || value === "assistant") setActiveTab(value);
          }}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="border-b bg-muted/20 p-2">
            <TabsList className="w-full">
              <TabsTrigger
                value="findings"
                className="flex-1 data-[state=active]:bg-background data-[state=active]:text-foreground"
              >
                Findings
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                  {run.findings.length}
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="assistant"
                className="flex-1 data-[state=active]:bg-background data-[state=active]:text-foreground"
              >
                Review assistant
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="findings" className="scrollbar-thin mt-0 min-h-0 flex-1 overflow-y-auto p-3">
            <FindingsPanel
              findings={run.findings}
              selectedFindingId={selectedFindingId}
              resolutionById={resolutionById}
              commentsById={commentsById}
              prHtmlUrl={pr.htmlUrl}
              onSelect={selectFinding}
              onResolve={resolveFinding}
              onReopen={reopenFinding}
              onDismiss={dismissFinding}
              onAddComment={addComment}
            />
          </TabsContent>
          <TabsContent value="assistant" className="mt-0 min-h-0 flex-1 overflow-hidden p-3">
            <AssistantPanel pullRequestId={pr.id} prNumber={pr.number} finding={selectedFinding} />
          </TabsContent>
        </Tabs>
      </Card>
    </div>
  );
}
