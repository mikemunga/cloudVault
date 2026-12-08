import { Link } from "react-router";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      
      <header className="border-b border-slate-800/80 backdrop-blur-sm sticky top-0 z-10 bg-slate-950/80">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white">
              CV
            </div>
            <span className="font-semibold text-lg tracking-tight">CloudVault</span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm"
            >
              Create Free Account
            </Link>
          </div>
        </div>
      </header>

      
      <main className="flex-1">
        <section className="max-w-5xl mx-auto px-6 pt-20 pb-16 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium mb-6">
            <span>Direct-to-S3 Presigned Uploads</span>
            <span>•</span>
            <span>Magic-Byte Verified</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-white leading-tight">
            Secure Cloud Storage,{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-cyan-400">
              Engineered to Scale.
            </span>
          </h1>

          <p className="mt-6 text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Upload, verify, and manage private files with zero server RAM bottlenecks.
            Built with S3 presigned URLs, binary magic-byte inspection, HttpOnly JWT
            cookies, and distributed Redis rate limiting.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/register"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition shadow-lg shadow-indigo-600/20"
            >
              Start Storing Free →
            </Link>
            <Link
              to="/login"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-sm transition"
            >
              Sign In to Vault
            </Link>
          </div>
        </section>

        {/* Architecture Feature Grid */}
        <section className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800">
            <div className="text-indigo-400 font-semibold text-sm mb-2">
              01. Presigned S3 Streaming
            </div>
            <h3 className="font-semibold text-white mb-2">Zero RAM Bottlenecks</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Files stream directly from your browser to S3 storage via short-lived
              cryptographic URLs—keeping API memory constant.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800">
            <div className="text-cyan-400 font-semibold text-sm mb-2">
              02. Magic-Byte Inspection
            </div>
            <h3 className="font-semibold text-white mb-2">Binary Header Checks</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Inspects the first 4,100 bytes via HTTP Range requests to verify real
              file signatures before marking uploads ready.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800">
            <div className="text-emerald-400 font-semibold text-sm mb-2">
              03. HttpOnly JWT Sessions
            </div>
            <h3 className="font-semibold text-white mb-2">Strict Tenant Isolation</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Cross-site XSS-proof cookies paired with per-user SQL ownership checks
              ensure complete privacy for every file.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800">
            <div className="text-amber-400 font-semibold text-sm mb-2">
              04. Redis Rate Limiting
            </div>
            <h3 className="font-semibold text-white mb-2">Abuse & Orphan Defense</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Distributed Upstash Redis sliding windows protect auth & upload routes
              while background jobs purge abandoned files.
            </p>
          </div>
        </section>
      </main>

      
      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        CloudVault • Built with React, TypeScript, Node.js, PostgreSQL, S3 & Redis
      </footer>
    </div>
  );
}