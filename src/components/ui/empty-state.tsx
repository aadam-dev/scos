type EmptyStateProps = {
  title: string;
  description: string;
  action?: React.ReactNode;
};

/** Nothing here yet: says what will appear and, when there is one, the way to start. */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-card bg-surface p-6 shadow-card">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <h3 className="font-medium text-ink">{title}</h3>
        <p className="max-w-[60ch] text-sm text-ink-3">{description}</p>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}
