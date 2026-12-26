import { formatStamp, relativeStamp } from '@/components/item-detail/item-detail-model';

type TimestampProps = {
  /** The moment, an ISO 8601 date and time. */
  value: string;
};

/** A moment as its exact local date and time ("2026-11-14 14:02"); the relative time ("last month") in the tooltip. */
export function Timestamp({ value }: TimestampProps) {
  return (
    <time dateTime={value} title={relativeStamp(value)}>
      {formatStamp(value)}
    </time>
  );
}
