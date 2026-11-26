// S1 sign-in. Desktop: brand panel + sign-in column; iPhone: centred icon, button at the bottom. The button starts the
// Pocket ID (OIDC) flow on the server (N0-14). The language button shows the other language, written in itself.
import type { Locale } from "@nido/i18n";
import { Globe, Info, KeyRound, Lock } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants } from "../../components/ui/button.tsx";
import { cn } from "../../lib/cn.ts";
import { type SignInError, SignInNotice } from "./sign-in-notice.tsx";

export const SIGN_IN_URL = "/api/auth/login";

function LanguageButton({ onChange }: { onChange: (locale: Locale) => void }): JSX.Element {
  const { t, i18n } = useTranslation();
  const other: Locale = i18n.language === "es" ? "en" : "es";
  return (
    <Button variant="ghost" size="sm" lang={other} onClick={() => onChange(other)}>
      <Globe aria-hidden="true" />
      {t("signIn.switchLanguage")}
    </Button>
  );
}

function Illustration(): JSX.Element {
  return (
    <svg viewBox="0 0 520 336" className="h-auto w-full max-w-[520px] self-center" aria-hidden="true">
      <rect x="0" y="0" width="168" height="320" rx="14" className="fill-primary" />
      <rect x="184" y="192" width="104" height="128" rx="14" className="fill-brown-solid" />
      <rect x="304" y="64" width="216" height="256" rx="14" className="fill-foreground" />
      <ellipse cx="432" cy="168" rx="30" ry="42" className="fill-person-2" />
      <ellipse cx="378" cy="178" rx="28" ry="36" className="fill-person-1" />
      <rect x="330" y="204" width="164" height="26" rx="13" className="fill-brown-solid" />
      <rect x="348" y="238" width="128" height="26" rx="13" className="fill-brown-solid" />
      <rect x="374" y="272" width="76" height="18" rx="9" className="fill-brown-solid" />
    </svg>
  );
}

const continueLink = cn(buttonVariants({ size: "lg" }), "w-full [&_svg]:size-(--icon-md)");

export function SignInPage({
  onChangeLanguage,
  error,
}: {
  onChangeLanguage: (locale: Locale) => void;
  error?: SignInError | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh">
      {/* Desktop */}
      <aside className="hidden flex-1 flex-col justify-between gap-12 border-r border-sidebar-border bg-sidebar p-12 md:flex">
        <div className="flex items-center gap-2.5">
          <img src="/icons/nido-icon.svg" width={32} height={32} alt="" className="rounded-md" />
          <span className="text-title font-bold tracking-tight">{t("common.appName")}</span>
        </div>
        <Illustration />
        <div className="flex max-w-[460px] flex-col gap-3">
          <p className="text-h1 font-[650] tracking-tight">{t("signIn.tagline")}</p>
          <p className="text-body text-muted-foreground">{t("signIn.description")}</p>
        </div>
      </aside>

      <main className="hidden flex-1 flex-col px-12 py-6 md:flex">
        <div className="flex justify-end">
          <LanguageButton onChange={onChangeLanguage} />
        </div>
        <div className="flex grow items-center justify-center py-12">
          <div className="flex w-full max-w-[380px] flex-col gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="text-page-title-mobile font-bold tracking-tight">{t("signIn.title")}</h1>
              <p className="text-body text-muted-foreground">{t("signIn.passkeyHint")}</p>
            </div>
            {error && <SignInNotice error={error} />}
            <a href={SIGN_IN_URL} className={continueLink}>
              <KeyRound aria-hidden="true" />
              {t("signIn.continue")}
            </a>
            <p className="flex items-start gap-2 text-small text-muted-foreground">
              <Info aria-hidden="true" className="mt-px size-(--icon-sm) shrink-0 stroke-[1.75]" />
              <span>{t("signIn.firstTime")}</span>
            </p>
          </div>
        </div>
      </main>

      {/* iPhone */}
      <div className="flex min-h-dvh w-full flex-col px-6 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] md:hidden">
        <div className="-mr-3 flex justify-end">
          <LanguageButton onChange={onChangeLanguage} />
        </div>
        <div className="flex grow flex-col items-center justify-center gap-5 text-center">
          <img src="/icons/nido-icon.svg" width={80} height={80} alt={t("common.appName")} className="rounded-[18px]" />
          <div className="flex flex-col gap-2">
            <h1 className="text-page-title-mobile font-bold tracking-tight">{t("signIn.title")}</h1>
            <p className="text-body text-muted-foreground">{t("signIn.descriptionMobile")}</p>
          </div>
        </div>
        <div className="flex flex-col gap-4 pb-2">
          {error && <SignInNotice error={error} />}
          <a href={SIGN_IN_URL} className={continueLink}>
            <KeyRound aria-hidden="true" />
            {t("signIn.continue")}
          </a>
          <p className="flex items-start justify-center gap-2 text-left text-small text-muted-foreground">
            <Lock aria-hidden="true" className="mt-px size-(--icon-sm) shrink-0 stroke-[1.75]" />
            <span>{t("signIn.passkeyHintFaceId")}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
