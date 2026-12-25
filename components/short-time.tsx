import { shortDate } from "@/lib/dates";

export const ShortTime = ({ value, className }: { value: string; className?: string }) => (
  <time dateTime={value} className={className}>
    {shortDate(value)}
  </time>
);
