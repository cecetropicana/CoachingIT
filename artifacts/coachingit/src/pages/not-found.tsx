import { useLocation } from "wouter";

export default function NotFound() {
  const [, setLocation] = useLocation();
  return (
    <div
      className="flex flex-col items-center justify-center h-screen gap-4 max-w-[430px] mx-auto px-6"
      style={{ background: "var(--ci-bg)" }}
    >
      <div
        className="text-5xl"
        style={{ fontFamily: "var(--app-font-serif)", color: "var(--ci-ink)" }}
      >
        404
      </div>
      <p style={{ color: "var(--ci-ink-dim)", fontFamily: "var(--app-font-sans)" }}>
        Page not found.
      </p>
      <button
        data-testid="button-go-home"
        onClick={() => setLocation("/home")}
        className="px-5 py-2.5 rounded-xl text-[14px]"
        style={{ background: "var(--ci-gold)", color: "var(--ci-ink)", fontFamily: "var(--app-font-sans)" }}
      >
        Go Home
      </button>
    </div>
  );
}
