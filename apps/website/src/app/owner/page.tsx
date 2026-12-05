import { redirect } from "next/navigation";
import { bizTextFor } from "@roamenu/shared-utils/biz-text";
import { currentOwnerUserId, ownerLanguage } from "@/lib/owner-session";
import { getUserProfile } from "@/services/user-profile-store";
import { OwnerHome } from "./owner-home";

/** The owner's restaurant: plan, usage, menus, and account. */
export default async function OwnerPage() {
  const userId = await currentOwnerUserId();
  if (!userId) redirect("/owner/sign-in");
  const language = await ownerLanguage();
  const profile = await getUserProfile(userId);
  return <OwnerHome text={bizTextFor(language)} language={language} displayName={profile?.displayName ?? ""} />;
}
