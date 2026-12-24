import Link from "next/link";
import { SearchXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ForgeMark } from "@/components/shell/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6">
      <Link href="/app" className="flex items-center gap-2.5" aria-label="ForgeIQ dashboard">
        <ForgeMark />
        <span className="text-sm font-semibold tracking-tight">ForgeIQ</span>
      </Link>
      <Empty className="max-w-md rounded-xl border py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>That page is not in this workspace</EmptyTitle>
          <EmptyDescription>
            The pull request, remediation job, or repository you asked for does not exist in the demo snapshot.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex flex-wrap justify-center gap-2">
          <Button asChild size="sm">
            <Link href="/app">Back to dashboard</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/app/pull-requests">Browse pull requests</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
