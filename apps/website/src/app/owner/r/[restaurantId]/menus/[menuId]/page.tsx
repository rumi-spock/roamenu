import { redirect } from "next/navigation";
import { bizTextFor } from "@roamenu/shared-utils/biz-text";
import { currentOwnerUserId, ownerLanguage } from "@/lib/owner-session";
import { MenuEditor } from "./menu-editor";

type MenuPageProps = { params: Promise<{ restaurantId: string; menuId: string }> };

/** One menu: its dishes and headings, scans, translations and publishing. */
export default async function OwnerMenuPage({ params }: MenuPageProps) {
  if (!(await currentOwnerUserId())) redirect("/owner/sign-in");
  const { restaurantId, menuId } = await params;
  const language = await ownerLanguage();
  return <MenuEditor text={bizTextFor(language)} language={language} restaurantId={restaurantId} menuId={menuId} />;
}
