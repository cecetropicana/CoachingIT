import { useLocation } from "wouter";
import { Home, MessageSquare, BookOpen, User } from "lucide-react";

const items = [
  { id: "home", label: "Home", icon: Home, path: "/home" },
  { id: "session", label: "Session", icon: MessageSquare, path: "/session/session" },
  { id: "journal", label: "Journal", icon: BookOpen, path: "/journal" },
  { id: "profile", label: "Profile", icon: User, path: "/profile" },
];

export function BottomNav() {
  const [location, setLocation] = useLocation();

  return (
    <nav
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] bg-[var(--ci-surface)] border-t border-[var(--ci-border)] flex z-50"
      style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}
    >
      {items.map(({ id, label, icon: Icon, path }) => {
        const isActive = location === path || (id === "session" && location.startsWith("/session"));
        return (
          <button
            key={id}
            data-testid={`nav-${id}`}
            onClick={() => setLocation(path)}
            className="flex-1 flex flex-col items-center gap-0.5 pt-2 pb-1 cursor-pointer transition-all duration-200"
          >
            <Icon
              size={20}
              className={isActive ? "text-[var(--ci-gold)]" : "text-[var(--ci-ink-dim)]"}
              strokeWidth={isActive ? 2 : 1.5}
            />
            <span
              className="font-mono text-[9px] tracking-widest uppercase"
              style={{ color: isActive ? "var(--ci-gold)" : "var(--ci-ink-dim)" }}
            >
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
