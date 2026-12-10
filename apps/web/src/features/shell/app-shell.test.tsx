// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "../../i18n.ts";
import { HOME, meFixture, PERSONAL } from "../../test/fixtures.ts";
import { AppShell } from "./app-shell.tsx";

afterEach(cleanup);

const renderShell = async (locale: "es" | "en", workspaceId: string) =>
  render(
    <I18nextProvider i18n={await createI18n(locale)}>
      <AppShell me={meFixture()} workspaceId={workspaceId} onSelectWorkspace={() => {}} />
    </I18nextProvider>,
  );

describe("AppShell", () => {
  it("shows who Hogar is shared with, and the user", async () => {
    await renderShell("es", HOME);
    const sidebar = screen.getByRole("complementary", { name: "Barra lateral" });
    expect(within(sidebar).getByText("Compartido con Camila")).toBeTruthy();
    expect(within(sidebar).getByRole("list", { name: "Miembros de Hogar" })).toBeTruthy();
    expect(within(sidebar).getByRole("tree", { name: "Páginas de Hogar" })).toBeTruthy();
    expect(within(sidebar).getByText("Nicolás")).toBeTruthy();
  });

  it("tells you Personal is private", async () => {
    await renderShell("es", PERSONAL);
    const sidebar = screen.getByRole("complementary", { name: "Barra lateral" });
    expect(within(sidebar).getByText("Solo tú ves estas páginas")).toBeTruthy();
    expect(within(sidebar).getByRole("tree", { name: "Páginas personales" })).toBeTruthy();
  });

  it("has the iPhone tabs Páginas · Buscar · Nueva, with Páginas current", async () => {
    await renderShell("es", HOME);
    const tabs = screen.getByRole("navigation", { name: "Secciones" });
    expect(
      within(tabs)
        .getAllByText(/Páginas|Buscar|Nueva/)
        .map((n) => n.textContent),
    ).toEqual(["Páginas", "Buscar", "Nueva"]);
    expect(within(tabs).getByText("Páginas").getAttribute("aria-current")).toBe("page");
  });

  it("renders in English", async () => {
    await renderShell("en", HOME);
    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeTruthy();
    expect(screen.getAllByText("Shared with Camila").length).toBeGreaterThan(0);
    expect(screen.getByRole("navigation", { name: "Sections" })).toBeTruthy();
  });
});
