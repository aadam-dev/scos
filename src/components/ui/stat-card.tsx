import { Card, CardContent } from "@/components/ui/card";

type StatCardProps = {
  label: string;
  value: string;
  helper?: string;
};

export function StatCard({ label, value, helper }: StatCardProps) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-ink-3">{label}</p>
        <p className="num mt-1.5 text-[1.75rem] leading-none font-normal tracking-[-0.03em] text-ink">{value}</p>
        {helper ? <p className="mt-1.5 text-xs text-ink-3">{helper}</p> : null}
      </CardContent>
    </Card>
  );
}
