// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../i18n.ts";
import { HOME, meFixture, PERSONAL } from "../../test/fixtures.ts";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

afterEach(cleanup);

describe("WorkspaceSwitcher", () => {
  it("offers Hogar and Personal as a radio group, with the current one checked", async () => {
    const i18n = await createI18n("es");
    const onSelect = vi.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <WorkspaceSwitcher workspaces={meFixture().workspaces} currentId={HOME} onSelect={onSelect} />
      </I18nextProvider>,
    );
    const group = screen.getByRole("radiogroup", { name: "Espacio" });
    expect(group).toBeTruthy();
    const home = screen.getByRole<HTMLInputElement>("radio", { name: "Hogar" });
    const personal = screen.getByRole<HTMLInputElement>("radio", { name: "Personal" });
    expect(home.checked).toBe(true);
    expect(personal.checked).toBe(false);
    fireEvent.click(personal);
    expect(onSelect).toHaveBeenCalledWith(PERSONAL);
  });

  it("names the workspaces in English too", async () => {
    const i18n = await createI18n("en");
    render(
      <I18nextProvider i18n={i18n}>
        <WorkspaceSwitcher workspaces={meFixture().workspaces} currentId={HOME} onSelect={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.getByRole("radiogroup", { name: "Workspace" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Home" })).toBeTruthy();
  });

  it("keeps two switchers on one page independent (desktop and iPhone layouts both render one)", async () => {
    const i18n = await createI18n("es");
    render(
      <I18nextProvider i18n={i18n}>
        <WorkspaceSwitcher workspaces={meFixture().workspaces} currentId={HOME} onSelect={() => {}} />
        <WorkspaceSwitcher workspaces={meFixture().workspaces} currentId={HOME} onSelect={() => {}} />
      </I18nextProvider>,
    );
    const homes = screen.getAllByRole<HTMLInputElement>("radio", { name: "Hogar" });
    expect(homes.map((r) => r.checked)).toEqual([true, true]);
  });
});
