import { formatStamp, relativeStamp } from '@/components/item-detail/item-detail-model';

type TimestampProps = {
  /** The moment, an ISO 8601 date and time. */
  value: string;
};

/** A moment as relative time ("last month"); the exact date and time in the tooltip. */
export function Timestamp({ value }: TimestampProps) {
  return (
    <time dateTime={value} title={formatStamp(value)}>
      {relativeStamp(value)}
    </time>
  );
}
