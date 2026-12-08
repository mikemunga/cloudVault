import { Navigate, Outlet } from "react-router";
import { useAuthStore } from "../store/useAuthStore";

export function ProtectedRoute() {
    const { user, isCheckingSession } = useAuthStore();
    if (isCheckingSession) return null;
    return user ? <Outlet /> : <Navigate to="/login" replace />;
}

export function GuestRoute() {
    const { user, isCheckingSession } = useAuthStore();
    if (isCheckingSession) return null;
    return user ? <Navigate to="/vault" replace /> : <Outlet />;
}
