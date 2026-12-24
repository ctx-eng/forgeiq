import {
  Activity,
  BookMarked,
  Building2,
  ChartBar,
  Cpu,
  FolderTree,
  GitPullRequest,
  GitPullRequestArrow,
  History,
  KeyRound,
  LayoutDashboard,
  Network,
  PackageSearch,
  ScanSearch,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  ShieldHalf,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";
import type { NavIconName } from "@/lib/navigation";
import { GitHubMark } from "./logo";

export function NavIcon({ name, className }: { name: NavIconName; className?: string }) {
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={className} aria-hidden />;
    case "pull-request":
      return <GitPullRequest className={className} aria-hidden />;
    case "reviews":
      return <ScanSearch className={className} aria-hidden />;
    case "repositories":
      return <FolderTree className={className} aria-hidden />;
    case "intelligence":
      return <Network className={className} aria-hidden />;
    case "security":
      return <ShieldCheck className={className} aria-hidden />;
    case "findings":
      return <ShieldAlert className={className} aria-hidden />;
    case "dependencies":
      return <PackageSearch className={className} aria-hidden />;
    case "secrets":
      return <KeyRound className={className} aria-hidden />;
    case "fix-queue":
      return <Wrench className={className} aria-hidden />;
    case "history":
      return <History className={className} aria-hidden />;
    case "fix-prs":
      return <GitPullRequestArrow className={className} aria-hidden />;
    case "operations":
      return <Activity className={className} aria-hidden />;
    case "metrics":
      return <ChartBar className={className} aria-hidden />;
    case "ai-usage":
      return <Sparkles className={className} aria-hidden />;
    case "audit":
      return <ScrollText className={className} aria-hidden />;
    case "github":
      return <GitHubMark className={className} />;
    case "providers":
      return <Cpu className={className} aria-hidden />;
    case "review-policy":
      return <SlidersHorizontal className={className} aria-hidden />;
    case "security-policy":
      return <ShieldHalf className={className} aria-hidden />;
    case "organization":
      return <Building2 className={className} aria-hidden />;
    case "members":
      return <Users className={className} aria-hidden />;
    default:
      return <BookMarked className={className} aria-hidden />;
  }
}
