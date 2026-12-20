"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-6 text-center">
      <h2 className="text-lg font-semibold text-slate-900">Something went wrong</h2>
      <p className="mt-2 text-sm text-slate-600">
        {process.env.NODE_ENV === "development" ? error.message : "The page couldn't be loaded. Your data has not been changed."}
      </p>
      {error.digest && <p className="mt-1 text-xs text-slate-400">Reference: {error.digest}</p>}
      <button type="button" onClick={reset} className="btn-primary mt-5">Try again</button>
    </div>
  );
}
