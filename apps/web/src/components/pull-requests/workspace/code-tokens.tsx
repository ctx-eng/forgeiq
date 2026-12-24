import * as React from "react";

const TOKEN_PATTERN =
  /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|if|else|for|while|await|async|export|import|from|type|interface|class|new|throw|try|catch|finally|switch|case|break|continue|default|extends|implements|public|private|readonly|pub|fn|impl|struct|enum|match|use|mod|mut|func|package|defer|go|select|range|map|resource|Statement|Effect|Action|Resource|FROM|WORKDIR|COPY|RUN|def|with|as|in|is|not|and|or|elif|lambda|pass|yield)\b|\b(true|false|null|None|nil|undefined|self|this)\b|\b(\d[\d_]*(?:\.\d+)?)\b|(\/\/[^\n]*|#[^\n]*)/g;

/**
 * Lightweight deterministic token colouring for diff lines. It is intentionally
 * regex-based: demo diffs are small snippets and we do not ship a full parser.
 */
export function CodeText({ content }: { content: string }) {
  if (!content) return <> </>;

  const nodes: React.ReactNode[] = [];
  const regex = new RegExp(TOKEN_PATTERN.source, "g");
  let lastIndex = 0;
  let key = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(content.slice(lastIndex, match.index));
    }
    const full = match[0];
    if (match[1]) {
      nodes.push(
        <span key={key++} className="text-success">
          {full}
        </span>
      );
    } else if (match[2]) {
      nodes.push(
        <span key={key++} className="text-primary">
          {full}
        </span>
      );
    } else if (match[3]) {
      nodes.push(
        <span key={key++} className="text-info">
          {full}
        </span>
      );
    } else if (match[4]) {
      nodes.push(
        <span key={key++} className="text-warning">
          {full}
        </span>
      );
    } else if (match[5]) {
      nodes.push(
        <span key={key++} className="text-muted-foreground italic">
          {full}
        </span>
      );
    } else {
      nodes.push(full);
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < content.length) {
    nodes.push(content.slice(lastIndex));
  }

  return <>{nodes}</>;
}
