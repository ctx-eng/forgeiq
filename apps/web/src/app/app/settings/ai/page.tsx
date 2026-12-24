import type { Metadata } from "next";
import { DemoBadge, DemoNotice, PageHeader } from "@/components/shared/page";
import { AiProvidersPanel } from "@/components/settings/ai-providers-panel";
import { getForgeIQApi } from "@/lib/forgeiq-api";
import { TimeAgo } from "@/components/shared/display";

export const metadata: Metadata = { title: "AI Provider Settings" };

export default async function AiProviderSettingsPage() {
  const settings = await getForgeIQApi().getAiProviderSettings();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Settings"
        title="AI providers"
        description="Opt-in controls, model provider endpoints, specialist routing, runtime guardrails, and cost visibility for AI review."
        meta={
          <>
            <DemoBadge />
            <span>
              {settings.providers.length} providers · updated <TimeAgo iso={settings.updatedAt} /> by {settings.updatedBy}
            </span>
          </>
        }
      />
      <DemoNotice compact>
        Demo data — API keys are never rendered in the browser. Key fields only display whether a key is configured and
        its non-sensitive hint. Form edits are validated locally and not saved.
      </DemoNotice>

      <AiProvidersPanel settings={settings} />
    </div>
  );
}
