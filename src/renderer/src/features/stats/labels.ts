import type { Bucket, BucketPoint } from '@shared/stats-engine'
import { formatDayShort, formatMonthYear } from '@renderer/lib/format'

export function bucketLabel(b: BucketPoint, bucket: Bucket): string {
  if (bucket === 'month') return formatMonthYear(b.start)
  return formatDayShort(b.start)
}
