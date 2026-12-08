import { create } from "zustand";
import { api } from "../lib/api";
import { queryClient } from "../lib/queryClient";

export interface AuthUser {
    id?: string;
    userId?: string;
    email: string;
}

interface AuthState {
    user: AuthUser | null;
    isCheckingSession: boolean;
    setUser: (user: AuthUser | null) => void;
    checkSession: () => Promise<void>;
    logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    isCheckingSession: true,
    setUser: (user) => set({ user }),
    checkSession: async () => {
        try {
            const { data } = await api.get<{ user: AuthUser }>("/api/auth/me");
            set({ user: data.user, isCheckingSession: false });
        } catch {
            set({ user: null, isCheckingSession: false });
        }
    },
    logout: async () => {
        try {
            await api.post("/api/auth/logout");
        } finally {
            queryClient.clear();
            set({ user: null });
        }
    },
}));
