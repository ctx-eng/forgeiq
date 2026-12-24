import { ReviewPolicyForm } from "@/components/settings/review-policy-form";
import { getForgeIQApi } from "@/lib/forgeiq-api";

export default async function ReviewPolicyGeneralPage() {
  const policy = await getForgeIQApi().getReviewPolicy();
  return <ReviewPolicyForm policy={policy} />;
}
