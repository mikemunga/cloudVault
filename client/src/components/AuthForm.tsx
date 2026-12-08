import { useState } from "react";
import { Link } from "react-router";
import { api, getErrorMessage } from "../lib/api";
import { useAuthStore, type AuthUser } from "../store/useAuthStore";



interface AuthFormProps {
    mode: "login" | "register";
}

export default function AuthForm({ mode }: AuthFormProps) {
    const isRegister = mode === "register";
    const setUser = useAuthStore((s) => s.setUser);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [show, setShow] = useState(true);
    


    async function handleSubmit(e: React.SubmitEvent) {
        e.preventDefault();
        setError(null);
        setSubmitting(true);
        try {
            const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
            const { data } = await api.post<AuthUser>(endpoint, { email, password });
            setUser(data);
        } catch (err) {
            setError(getErrorMessage(err, isRegister ? "Registration failed" : "Login failed"));
        } finally {
            setSubmitting(false);
        }
    }

 function toggleShowPwd() {
    setShow(!show)
 }
    return (
        <div className="flex min-h-dvh items-center justify-center bg-slate-700 px-4 text-slate-100">
            <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8 shadow-xl">
                <h1 className="text-xl font-bold text-white">
                    {isRegister ? "Create your CloudVault account" : "Sign in to CloudVault"}
                </h1>
                <p className="mt-1 text-sm text-slate-300">
                    {isRegister ? "Private S3 file storage" : "Access your private files"}
                </p>

                {error && (
                    <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-300">Email</label>
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-300">Password</label>
                        <input
                            type={show? "password" : "text"}
                            required
                            minLength={8}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
                        />
                        <button
                        type="button"
                        className="hover:text-blue-500 text-xs"
                        onClick={toggleShowPwd}
                        >{show ? "Show password" : "Hide password"}</button>
                    </div>
                    <button
                        type="submit"
                        disabled={submitting}
                        className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                    >
                        {submitting ? "Please wait..." : isRegister ? "Create Account" : "Sign In"}
                    </button>
                </form>

                <p className="mt-5 text-center text-xs text-slate-400">
                    {isRegister ? "Already have an account? " : "Don't have an account? "}
                    <Link
                        to={isRegister ? "/login" : "/register"}
                        className="font-medium text-indigo-400 hover:text-indigo-300"
                    >
                        {isRegister ? "Sign in" : "Create one"}
                    </Link>
                </p>
            </div>
        </div>
    );
}
