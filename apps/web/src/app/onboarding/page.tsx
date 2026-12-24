import type { Metadata } from "next";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export const metadata: Metadata = { title: "Setup" };

export default async function OnboardingPage() {
  const api = getForgeIQApi();
  const [options, github, reviewPolicy] = await Promise.all([
    api.getOnboardingOptions(),
    api.getGitHubIntegration(),
    api.getReviewPolicy(),
  ]);

  return <OnboardingFlow options={options} github={github} defaultPolicy={reviewPolicy} />;
}
