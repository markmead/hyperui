export type Status = 'fresh' | 'updated'

const STATUS_MAP: Record<Status, { color: string; label: string }> = {
  fresh: {
    color: 'bg-green-600',
    label: 'New',
  },
  updated: {
    color: 'bg-blue-500',
    label: 'Updated',
  },
}

export const getStatus = (status: Status): { color: string; label: string } => {
  const statusEntry = STATUS_MAP[status]

  if (!statusEntry) {
    throw new Error(`Unknown status: "${status}"`)
  }

  return statusEntry
}
