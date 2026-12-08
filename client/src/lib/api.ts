import axios from "axios";

export const api = axios.create({
    withCredentials: true,
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:4000"
});

export function getErrorMessage(err: unknown, fallback = "Something went wrong"): string {
    if (axios.isAxiosError(err)) {
        return err.response?.data?.error || err.message || fallback;
    }
    if (err instanceof Error) return err.message;
    return fallback;
}
