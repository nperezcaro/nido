// S2 structure: the authenticated shell, still empty (pages arrive in Phase 1). Desktop: sidebar + page area.
// iPhone: "Páginas" header, workspace switcher, page list and bottom tabs Páginas · Buscar · Nueva.
// Controls whose features come later (new page, search, trash, settings) are shown dimmed and disabled.
import type { Me, MeWorkspace } from "@nido/contracts";
import { FilePlus, NotebookPen, Plus, Search, Settings, Trash2 } from "lucide-react";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "../../components/ui/avatar.tsx";
import { Button } from "../../components/ui/button.tsx";
import { cn } from "../../lib/cn.ts";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

interface ShellProps {
  me: Me;
  workspaceId: string;
  onSelectWorkspace: (id: string) => void;
}

function useWorkspaceLabels(workspace: MeWorkspace, me: Me) {
  const { t } = useTranslation();
  const name = workspace.kind === "shared" ? t("common.workspace.home") : t("common.workspace.personal");
  const others = workspace.members.filter((m) => m.userId !== me.user.id);
  const membersText =
    workspace.kind === "personal" || others.length === 0
      ? t("appShell.sidebar.personalOnlyYou")
      : t("appShell.sidebar.sharedWith", { name: others.map((m) => m.displayName).join(", ") });
  return {
    name,
    membersText,
    treeLabel: workspace.kind === "shared" ? t("appShell.sidebar.treeHome") : t("appShell.sidebar.treePersonal"),
  };
}

function Members({ workspace, me, className }: { workspace: MeWorkspace; me: Me; className?: string }): JSX.Element {
  const { t } = useTranslation();
  const { name, membersText } = useWorkspaceLabels(workspace, me);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <ul
        aria-label={t("appShell.sidebar.membersLabel", { workspace: name })}
        className="m-0 flex list-none -space-x-1 p-0"
      >
        {workspace.members.map((m) => (
          <li key={m.userId} className="flex">
            <Avatar name={m.displayName} person={m.person} size="xs" className="ring-2 ring-sidebar" />
          </li>
        ))}
      </ul>
      <span className="text-small text-muted-foreground">{membersText}</span>
    </div>
  );
}

function Row({ icon, children, end }: { icon: ReactNode; children: ReactNode; end?: ReactNode }): JSX.Element {
  return (
    <button
      type="button"
      disabled
      className="flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-ui text-sidebar-foreground disabled:opacity-50 in-data-[density=touch]:h-11 in-data-[density=touch]:text-ui-touch [&_svg]:size-(--icon-sm) [&_svg]:stroke-[1.75] [&_svg]:text-muted-foreground in-data-[density=touch]:[&_svg]:size-(--icon-md)"
    >
      {icon}
      <span className="grow text-left">{children}</span>
      {end}
    </button>
  );
}

function MoreRows(): JSX.Element {
  const { t } = useTranslation();
  return (
    <fieldset aria-label={t("appShell.sidebar.more")} className="m-0 flex min-w-0 flex-col gap-px border-0 p-0">
      <Row icon={<Trash2 aria-hidden="true" />}>{t("appShell.sidebar.trash")}</Row>
      <Row icon={<Settings aria-hidden="true" />}>{t("appShell.sidebar.settings")}</Row>
    </fieldset>
  );
}

export function AppShell({ me, workspaceId, onSelectWorkspace }: ShellProps): JSX.Element | null {
  const workspace = me.workspaces.find((w) => w.id === workspaceId) ?? me.workspaces[0];
  return workspace ? <ShellLayout me={me} workspace={workspace} onSelectWorkspace={onSelectWorkspace} /> : null;
}

function ShellLayout({
  me,
  workspace,
  onSelectWorkspace,
}: {
  me: Me;
  workspace: MeWorkspace;
  onSelectWorkspace: (id: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { name, treeLabel } = useWorkspaceLabels(workspace, me);

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside
        aria-label={t("appShell.sidebar.label")}
        className="hidden w-(--sidebar-width) shrink-0 flex-col gap-0.5 border-r border-sidebar-border bg-sidebar p-2 text-sidebar-foreground md:flex"
      >
        <div className="flex h-10 items-center gap-2 pr-0.5 pl-2">
          <img src="/icons/nido-icon.svg" width={20} height={20} alt="" className="rounded-[5px]" />
          <span className="grow text-[15px] leading-5 font-bold">{t("common.appName")}</span>
          <Button variant="ghost" size="icon-sm" disabled aria-label={t("appShell.sidebar.newPage")}>
            <Plus aria-hidden="true" />
          </Button>
        </div>
        <WorkspaceSwitcher
          className="mt-1"
          workspaces={me.workspaces}
          currentId={workspace.id}
          onSelect={onSelectWorkspace}
        />
        <Members workspace={workspace} me={me} className="px-2 pt-2 pb-2.5" />
        <fieldset aria-label={t("appShell.sidebar.shortcuts")} className="m-0 min-w-0 border-0 p-0">
          <Row
            icon={<Search aria-hidden="true" />}
            end={<kbd className="font-mono text-kbd text-muted-foreground">Ctrl K</kbd>}
          >
            {t("appShell.sidebar.search")}
          </Row>
        </fieldset>
        <div className="flex h-8 items-center justify-between pt-3 pr-0.5 pl-2">
          <span className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">
            {t("appShell.sidebar.pages")}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled
            aria-label={t("appShell.sidebar.newPageIn", { workspace: name })}
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>
        <div role="tree" aria-label={treeLabel} className="flex grow flex-col gap-px" />
        <MoreRows />
        {/* Opens account and settings once Settings exists (S11). */}
        <button
          type="button"
          disabled
          aria-label={t("appShell.sidebar.account")}
          className="mt-1.5 flex items-center gap-2 border-t border-sidebar-border px-2 pt-2.5 pb-1 text-left"
        >
          <Avatar name={me.user.displayName} person={me.user.person} size="sm" />
          <span className="text-ui font-semibold">{me.user.displayName}</span>
        </button>
      </aside>

      {/* Desktop page area: empty until pages exist (Phase 1) */}
      <main className="hidden min-w-0 grow flex-col md:flex">
        <header className="flex h-11 items-center px-3 text-ui text-muted-foreground">{name}</header>
      </main>

      {/* iPhone */}
      <div className="flex h-dvh w-full flex-col pt-[env(safe-area-inset-top)] md:hidden">
        <header className="flex h-[52px] shrink-0 items-center justify-between pr-2.5 pl-4">
          <h1 className="text-page-title-mobile font-bold tracking-tight">{t("appShell.tabs.pages")}</h1>
          <button
            type="button"
            disabled
            aria-label={t("appShell.sidebar.account")}
            className="grid size-11 place-items-center"
          >
            <Avatar name={me.user.displayName} person={me.user.person} />
          </button>
        </header>
        <div className="shrink-0 px-4 pt-2">
          <WorkspaceSwitcher workspaces={me.workspaces} currentId={workspace.id} onSelect={onSelectWorkspace} />
        </div>
        <Members workspace={workspace} me={me} className="shrink-0 px-5 pt-2.5 pb-1.5" />
        <div className="min-h-0 grow overflow-y-auto px-2">
          <div role="tree" aria-label={treeLabel} />
          <div className="mt-2 border-t border-border pt-2">
            <MoreRows />
          </div>
        </div>
        <nav
          aria-label={t("appShell.tabs.label")}
          className="grid shrink-0 grid-cols-3 items-center border-t border-border bg-sidebar px-2 pb-[env(safe-area-inset-bottom)]"
        >
          <span
            aria-current="page"
            className="flex h-[52px] flex-col items-center justify-center gap-0.5 text-caption font-semibold text-primary"
          >
            <NotebookPen aria-hidden="true" className="size-6 stroke-[1.75]" />
            {t("appShell.tabs.pages")}
          </span>
          <button
            type="button"
            disabled
            className="flex h-[52px] flex-col items-center justify-center gap-0.5 text-caption font-medium text-muted-foreground disabled:opacity-50"
          >
            <Search aria-hidden="true" className="size-6 stroke-[1.75]" />
            {t("appShell.tabs.search")}
          </button>
          <button
            type="button"
            disabled
            className="flex h-[52px] flex-col items-center justify-center gap-0.5 text-caption font-medium text-muted-foreground disabled:opacity-50"
          >
            <FilePlus aria-hidden="true" className="size-6 stroke-[1.75]" />
            {t("appShell.tabs.new")}
          </button>
        </nav>
      </div>
    </div>
  );
}
