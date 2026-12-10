// Routes (TanStack Router, code-based): /sign-in for signed-out users; /w/$workspaceId is the shell. "/" sends you to
// the shared workspace (Hogar). Who is signed in comes from GET /api/me through TanStack Query.
import type { Locale } from "@nido/i18n";
import type { QueryClient } from "@tanstack/react-query";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import type { JSX } from "react";
import { meQuery } from "./api/me.ts";
import { AppShell } from "./features/shell/app-shell.tsx";
import { sortWorkspaces } from "./features/shell/workspace-switcher.tsx";
import { SignInPage } from "./features/sign-in/sign-in-page.tsx";

export interface RouterContext {
  queryClient: QueryClient;
  changeLanguage: (locale: Locale) => void;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: Outlet });

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in",
  validateSearch: (search: Record<string, unknown>): { error?: "signin_failed" | "no_access" } =>
    search.error === "signin_failed" || search.error === "no_access" ? { error: search.error } : {},
  beforeLoad: async ({ context }) => {
    if (await context.queryClient.ensureQueryData(meQuery)) throw redirect({ to: "/" });
  },
  component: function SignInRoute(): JSX.Element {
    const { changeLanguage } = signInRoute.useRouteContext();
    const { error } = signInRoute.useSearch();
    return <SignInPage onChangeLanguage={changeLanguage} error={error} />;
  },
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: "/sign-in" });
    const first = sortWorkspaces(me.workspaces)[0];
    if (first) throw redirect({ to: "/w/$workspaceId", params: { workspaceId: first.id } });
  },
});

const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/w/$workspaceId",
  beforeLoad: async ({ context, params }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: "/sign-in" });
    if (!me.workspaces.some((w) => w.id === params.workspaceId)) throw redirect({ to: "/" });
  },
  component: function WorkspaceRoute(): JSX.Element | null {
    const { workspaceId } = workspaceRoute.useParams();
    const navigate = useNavigate();
    const { data: me } = useSuspenseQuery(meQuery);
    if (!me) return null;
    return (
      <AppShell
        me={me}
        workspaceId={workspaceId}
        onSelectWorkspace={(id) => navigate({ to: "/w/$workspaceId", params: { workspaceId: id } })}
      />
    );
  },
});

const routeTree = rootRoute.addChildren([signInRoute, indexRoute, workspaceRoute]);

export function createAppRouter(context: RouterContext) {
  return createRouter({ routeTree, context, defaultPreload: "intent" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
