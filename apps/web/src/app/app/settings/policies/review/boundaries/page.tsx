import { ReviewBoundariesForm } from "@/components/settings/review-boundaries-form";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export default async function ReviewPolicyBoundariesPage() {
  const policy = await getForgeIQApi().getReviewPolicy();
  return <ReviewBoundariesForm policy={policy} />;
}
