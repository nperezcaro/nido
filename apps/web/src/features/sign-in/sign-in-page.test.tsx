// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "../../i18n.ts";
import { SIGN_IN_URL, SignInPage } from "./sign-in-page.tsx";

afterEach(cleanup);

describe("SignInPage", () => {
  it("links the main button to the Pocket ID sign-in flow", async () => {
    render(
      <I18nextProvider i18n={await createI18n("es")}>
        <SignInPage onChangeLanguage={() => {}} />
      </I18nextProvider>,
    );
    const links = screen.getAllByRole("link", { name: "Continuar con Pocket ID" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([SIGN_IN_URL, SIGN_IN_URL]);
  });

  it("offers the other language, written in that language, and switches to it", async () => {
    const i18n = await createI18n("es");
    render(
      <I18nextProvider i18n={i18n}>
        <SignInPage onChangeLanguage={(locale) => void i18n.changeLanguage(locale)} />
      </I18nextProvider>,
    );
    const [button] = screen.getAllByRole("button", { name: "English" });
    expect(button?.getAttribute("lang")).toBe("en");
    fireEvent.click(button as HTMLElement);
    expect((await screen.findAllByRole("heading", { name: "Sign in to Nido" })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Español" }).length).toBeGreaterThan(0);
  });
});
