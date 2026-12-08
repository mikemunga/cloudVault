import { createBrowserRouter, Navigate, Outlet, redirect, RouterProvider } from "react-router";
import { useAuthStore } from "./store/useAuthStore";
import { GuestRoute, ProtectedRoute } from "./components/RouteGuards";
import AuthForm from "./components/AuthForm";
import Upload from "./upload";
import LandingPage from "./pages/landingPage";

async function protectedLoader() {
    const store = useAuthStore.getState();
    if (store.isCheckingSession) {
        await store.checkSession();
    }
    if (!useAuthStore.getState().user) {
        throw redirect("/login");
    }
    return null;
}

async function guestLoader() {
    const store = useAuthStore.getState();
    if (store.isCheckingSession) {
        await store.checkSession();
    }
    if (useAuthStore.getState().user) {
        throw redirect("/vault");
    }
    return null;
}

function VaultLayout() {
    const { user, logout } = useAuthStore();

    return (
        <div className="min-h-dvh bg-slate-950 text-slate-100">
            <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900/80 backdrop-blur">
                <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6 sm:py-3.5">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-xs font-bold text-indigo-400">
                            CV
                        </div>
                        <span className="text-sm sm:text-base font-semibold tracking-tight text-white">
                            CloudVault
                        </span>
                    </div>
                    <div className="flex items-center gap-3 sm:gap-4">
                        <span className="hidden sm:inline text-sm text-slate-400">{user?.email}</span>
                        <button
                            type="button"
                            onClick={logout}
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 sm:px-3.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                        >
                            Sign Out
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
                <Outlet />
            </main>
        </div>
    );
}

const router = createBrowserRouter([
    {
        loader: guestLoader,
        HydrateFallback: () => <div className="min-h-dvh bg-slate-950" />,
        element: <GuestRoute />,
        children: [
            {path: "/", element: <LandingPage/>},
            { path: "/login", element: <AuthForm mode="login" /> },
            { path: "/register", element: <AuthForm mode="register" /> },
        ],
    },
    {
        loader: protectedLoader,
        HydrateFallback: () => <div className="min-h-dvh bg-slate-950" />,
        element: <ProtectedRoute />,
        children: [
            {
                element: <VaultLayout />,
                children: [{ path: "/vault", element: <Upload /> }],
            },
        ],
    },
    {
        path: "*",
        element: <Navigate to="/vault" replace />,
    },
]);

export default function App() {
    return <RouterProvider router={router} />;
}
