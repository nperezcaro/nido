// S1 states: "couldn't sign in" and "this account has no access" (M20). The second explains who Nido is for and
// offers to switch account (when Pocket ID can end its session) or to sign out of Nido.
import { CircleX, ShieldAlert } from "lucide-react";
import { type JSX, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type DeniedInfo, fetchDenied, signOut } from "../../api/client.ts";
import { Button } from "../../components/ui/button.tsx";

export type SignInError = "signin_failed" | "no_access";

function Alert({
  icon,
  title,
  children,
}: {
  icon: JSX.Element;
  title: string;
  children: JSX.Element | string;
}): JSX.Element {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-md bg-red-bg px-3.5 py-3 text-ui">
      <span className="pt-0.5 text-destructive [&_svg]:size-(--icon-sm) [&_svg]:stroke-[1.75]">{icon}</span>
      <div className="flex flex-col gap-0.5">
        <strong className="font-semibold text-red-text">{title}</strong>
        <span className="text-foreground">{children}</span>
      </div>
    </div>
  );
}

export function SignInNotice({ error }: { error: SignInError }): JSX.Element | null {
  const { t } = useTranslation();
  const [denied, setDenied] = useState<DeniedInfo | null>(null);
  useEffect(() => {
    if (error === "no_access") void fetchDenied().then(setDenied);
  }, [error]);

  if (error === "signin_failed") {
    return (
      <Alert icon={<CircleX aria-hidden="true" />} title={t("signIn.error.title")}>
        {t("signIn.error.body")}
      </Alert>
    );
  }
  if (!denied) return null;
  const owner = denied.owner ?? "";
  const partner = denied.partner ?? owner;
  const leave = async () => {
    const { endSessionUrl } = await signOut();
    window.location.assign(denied.endSessionUrl ?? endSessionUrl ?? "/sign-in");
  };
  return (
    <div className="flex flex-col gap-4">
      <Alert icon={<ShieldAlert aria-hidden="true" />} title={t("signIn.noAccess.title")}>
        {t("signIn.noAccess.body", { email: denied.email, owner, partner })}
      </Alert>
      <Button variant="outline" onClick={() => void leave()}>
        {denied.endSessionUrl ? t("signIn.noAccess.switchAccount") : t("signIn.noAccess.signOut")}
      </Button>
      <p className="text-small text-muted-foreground">{t("signIn.noAccess.help", { owner })}</p>
    </div>
  );
}
