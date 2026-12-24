"use client";

import * as React from "react";
import { BotIcon, FileCode2Icon, SendIcon, SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { AssistantResponse, ReviewFinding } from "@/lib/forgeiq-api/types";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: AssistantResponse["sources"];
}

const BASE_PROMPTS = [
  "Explain this pull request",
  "What is the security impact?",
  "How could this break production?",
  "Suggest a safe fix",
  "Generate additional tests",
];

function FormattedAnswer({ content }: { content: string }) {
  const parts = content.split("```");
  return (
    <div className="flex flex-col gap-1.5">
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <pre
            key={index}
            className="scrollbar-thin overflow-x-auto rounded-md border bg-background/80 p-2.5 font-mono text-[11px] leading-relaxed text-foreground"
          >
            <code>{part.replace(/^diff\n/, "").replace(/^\n+|\n+$/g, "")}</code>
          </pre>
        ) : (
          <p key={index} className="text-[13px] leading-relaxed break-words whitespace-pre-wrap">
            {part.replace(/^\n+|\n+$/g, "")}
          </p>
        )
      )}
    </div>
  );
}

export function AssistantPanel({
  pullRequestId,
  prNumber,
  finding,
}: {
  pullRequestId: string;
  prNumber: number;
  finding: ReviewFinding | null;
}) {
  const [messages, setMessages] = React.useState<ChatMessage[]>([
    {
      id: "assistant-intro",
      role: "assistant",
      content: `I'm the ForgeIQ review assistant, scoped to PR #${prNumber}. Ask me to explain the pull request, a finding, its security impact, the merge risk, or a safe fix. Press Enter to send and Shift+Enter for a new line.`,
    },
  ]);
  const [input, setInput] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const container = scrollRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  }, [messages, loading]);

  const prompts = React.useMemo(() => {
    const withFinding = finding ? ["Why is this finding important?", ...BASE_PROMPTS] : ["Why is this finding important?", ...BASE_PROMPTS];
    return Array.from(new Set(withFinding));
  }, [finding]);

  const send = async (questionOverride?: string) => {
    const question = (questionOverride ?? input).trim();
    if (!question || loading) return;

    setError(null);
    setInput("");
    const userMessage: ChatMessage = { id: `user-${Date.now()}`, role: "user", content: question };
    const history = messages.slice(-6).map((message) => ({ role: message.role, content: message.content }));
    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pullRequestId,
          findingId: finding?.id ?? null,
          question,
          history,
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Assistant request failed";
        throw new Error(message);
      }
      const data = payload as AssistantResponse;
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: data.answer,
          sources: data.sources,
        },
      ]);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? `The assistant could not answer: ${requestError.message}`
          : "The assistant could not answer."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 border-b px-1 pb-3">
        <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          <SparklesIcon className="size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            Context: <span className="font-medium text-foreground">PR #{prNumber}</span>
            {finding ? (
              <>
                {" "}
                · <span className="font-medium text-foreground">{finding.title}</span> ({finding.path}:{finding.startLine})
              </>
            ) : (
              " · no finding selected"
            )}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested questions">
          {prompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => void send(prompt)}
              className="rounded-full border bg-background px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto py-3">
        <ol className="flex flex-col gap-3" aria-live="polite">
          {messages.map((message) => (
            <li
              key={message.id}
              className={cn("flex gap-2.5", message.role === "user" ? "flex-row-reverse" : "flex-row")}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md",
                  message.role === "user" ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground"
                )}
                aria-hidden
              >
                {message.role === "user" ? <BotIcon className="size-3.5" /> : <SparklesIcon className="size-3.5" />}
              </span>
              <div
                className={cn(
                  "flex min-w-0 max-w-[92%] flex-col gap-1.5 rounded-lg px-3 py-2",
                  message.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : "border bg-muted/40 text-foreground"
                )}
              >
                {message.role === "assistant" ? (
                  <FormattedAnswer content={message.content} />
                ) : (
                  <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap">{message.content}</p>
                )}
                {message.sources && message.sources.length > 0 ? (
                  <div className="flex flex-col gap-1 border-t pt-1.5">
                    <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                      Sources
                    </span>
                    <ul className="flex flex-col gap-1">
                      {message.sources.map((source, index) => (
                        <li
                          key={`${source.label}-${index}`}
                          className="flex items-start gap-1.5 text-[11px] text-muted-foreground"
                        >
                          <FileCode2Icon className="mt-0.5 size-3 shrink-0" aria-hidden />
                          <span className="min-w-0">
                            <span className="text-foreground">{source.label}</span>
                            {source.path ? (
                              <>
                                {" "}
                                · <span className="font-mono">{source.path}</span>
                                {source.line ? `:${source.line}` : ""}
                              </>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
          {loading ? (
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground" aria-hidden>
                <SparklesIcon className="size-3.5" />
              </span>
              <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <Spinner className="size-3.5" />
                Reading the review context…
              </div>
            </li>
          ) : null}
        </ol>
        {error ? (
          <p role="alert" className="mt-3 rounded-lg border border-critical/30 bg-critical/10 px-3 py-2 text-xs text-critical">
            {error}
          </p>
        ) : null}
      </div>

      <form
        className="flex flex-col gap-1.5 border-t pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Label htmlFor="assistant-input" className="sr-only">
          Ask the review assistant
        </Label>
        <div className="flex items-end gap-2">
          <Textarea
            id="assistant-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask about this pull request or finding…"
            rows={2}
            className="min-h-16 flex-1 text-[13px]"
            disabled={loading}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                event.nativeEvent.keyCode !== 229
              ) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <Button type="submit" size="icon" disabled={loading || input.trim().length === 0} aria-label="Send message">
            <SendIcon aria-hidden />
          </Button>
        </div>
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Demo assistant · answers are generated from the fixture review data on the server; no AI provider is called.
        </p>
      </form>
    </div>
  );
}
