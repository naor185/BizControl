export default function StatCard({
    label,
    value,
    hint,
}: {
    label: string;
    value: string;
    hint?: string;
}) {
    return (
        <div className="rounded-card border bg-white p-4 shadow-raised">
            <div className="text-sm text-ink-muted">{label}</div>
            <div className="mt-2 text-2xl font-semibold">{value}</div>
            {hint ? <div className="mt-1 text-xs text-ink-subtle">{hint}</div> : null}
        </div>
    );
}
