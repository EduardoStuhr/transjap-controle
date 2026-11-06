import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  useNavigate,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { LoginPanel } from "@/components/LoginPanel";
import { Toaster } from "@/components/ui/sonner";
import { useAuthStore } from "@/lib/auth-store";
import {
  configureCapacitorShell,
  installMobileViewportGuards,
  isNativeCapacitor,
} from "@/lib/capacitor-shell";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você está procurando não existe ou foi movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado. Tente recarregar ou volte para o início.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Voltar ao início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
      },
      { name: "theme-color", content: "#05070c" },
      { name: "color-scheme", content: "dark" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Transjap Sistema" },
      { title: "Transjap Sistema - Sistema Operacional" },
      {
        name: "description",
        content: "Sistema operacional e controle de manutenção da frota Transjap.",
      },
      { name: "author", content: "Transjap" },
      { property: "og:title", content: "Transjap Sistema" },
      { property: "og:description", content: "Sistema operacional e controle de manutenção." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap",
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/pwa-icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "icon", href: "/pwa-icon-512.png", type: "image/png", sizes: "512x512" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "shortcut icon", href: "/pwa-icon-192.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const [clientReady, setClientReady] = useState(false);

  useEffect(() => {
    const cleanupViewport = installMobileViewportGuards();
    void configureCapacitorShell();
    setClientReady(true);
    return cleanupViewport;
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        void registration?.update().catch(() => undefined);
      }
    };
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((result) => {
        if (disposed) return;
        registration = result;
        checkForUpdate();
      })
      .catch(() => undefined);
    window.addEventListener("focus", checkForUpdate);
    document.addEventListener("visibilitychange", checkForUpdate);
    return () => {
      disposed = true;
      window.removeEventListener("focus", checkForUpdate);
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {clientReady ? (
        <AccessGate>
          <Outlet />
        </AccessGate>
      ) : (
        <div className="min-h-screen bg-background" />
      )}
      <Toaster position="top-right" theme="dark" richColors />
    </QueryClientProvider>
  );
}

function AccessGate({ children }: { children: ReactNode }) {
  if (isNativeCapacitor()) {
    return <NativeOperatorGate>{children}</NativeOperatorGate>;
  }

  return <WebAuthGate>{children}</WebAuthGate>;
}

function NativeOperatorGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isOperador = pathname === "/operador";

  useEffect(() => {
    if (!isOperador) {
      navigate({ to: "/operador", replace: true });
    }
  }, [isOperador, navigate]);

  if (!isOperador) {
    return <div className="min-h-screen bg-background" />;
  }

  return children;
}

function WebAuthGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const hydrated = useAuthStore((state) => state.hydrated);
  const serverValidated = useAuthStore((state) => state.serverValidated);
  const user = useAuthStore((state) => state.user);
  const isLogin = pathname === "/login";

  // --- AUTH GATE ---
  useEffect(() => {
    if (!hydrated || !serverValidated) return;
    if (!user && !isLogin) {
      navigate({ to: "/login", search: { redirect: pathname } });
    }
    if (user && isLogin) {
      navigate({ to: "/", replace: true });
    }
  }, [hydrated, isLogin, navigate, pathname, serverValidated, user]);

  // Show blank screen while auth hydrates (prevents admin layout flash)
  if ((!hydrated || !serverValidated) && !isLogin) {
    return <div className="min-h-screen bg-background" />;
  }

  // Not logged in → show login panel
  if (!user && !isLogin) {
    const safeRedirect = pathname && pathname !== "/login" ? pathname : "/";
    return <LoginPanel onSuccess={() => navigate({ to: safeRedirect })} />;
  }

  return children;
}
