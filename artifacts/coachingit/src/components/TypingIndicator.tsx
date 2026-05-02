export function TypingIndicator() {
  return (
    <div className="flex items-start gap-1 bubble-enter">
      <div
        className="rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm border border-[var(--ci-border)]"
        style={{ background: "var(--ci-surface)" }}
      >
        <div className="flex gap-1.5 items-center h-4">
          <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--ci-ink-dim)] block" />
          <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--ci-ink-dim)] block" />
          <span className="typing-dot w-1.5 h-1.5 rounded-full bg-[var(--ci-ink-dim)] block" />
        </div>
      </div>
    </div>
  );
}
