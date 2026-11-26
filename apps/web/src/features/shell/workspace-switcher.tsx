// Hogar / Personal toggle (S2): a radio group, Hogar first. Labels come from the workspace kind, not its name.
import type { MeWorkspace } from "@nido/contracts";
import { House, Lock } from "lucide-react";
import { type JSX, useId } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";

export function sortWorkspaces(workspaces: readonly MeWorkspace[]): MeWorkspace[] {
  return [...workspaces].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "shared" ? -1 : 1));
}

export function WorkspaceSwitcher({
  workspaces,
  currentId,
  onSelect,
  className,
}: {
  workspaces: readonly MeWorkspace[];
  currentId: string;
  onSelect: (id: string) => void;
  className?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const name = useId(); // one radio group per switcher: the desktop and iPhone layouts each render one
  return (
    <div
      role="radiogroup"
      aria-label={t("appShell.sidebar.workspaceSwitch")}
      className={cn("grid grid-cols-2 gap-0.5 rounded-md bg-secondary p-[3px]", className)}
    >
      {sortWorkspaces(workspaces).map((ws) => {
        const checked = ws.id === currentId;
        const Icon = ws.kind === "shared" ? House : Lock;
        return (
          <label
            key={ws.id}
            className={cn(
              "flex h-[30px] cursor-pointer items-center justify-center gap-1.5 rounded-sm text-ui has-[:focus-visible]:shadow-(--focus-ring) [&_svg]:size-(--icon-sm) [&_svg]:stroke-[1.75]",
              "in-data-[density=touch]:h-[38px] in-data-[density=touch]:text-ui-touch",
              checked ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <input
              type="radio"
              name={name}
              value={ws.id}
              checked={checked}
              onChange={() => onSelect(ws.id)}
              className="sr-only"
            />
            <Icon aria-hidden="true" />
            {ws.kind === "shared" ? t("common.workspace.home") : t("common.workspace.personal")}
          </label>
        );
      })}
    </div>
  );
}
