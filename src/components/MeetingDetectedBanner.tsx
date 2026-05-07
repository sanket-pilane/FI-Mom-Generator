// Stub — shows when a meeting is auto-detected by the Rust process watcher
export function MeetingDetectedBanner({ platform }: { platform?: string }) {
  if (!platform) return null
  return (
    <div className="px-4 py-2 bg-blue-500/10 border-b border-blue-500/20 text-sm text-blue-600 dark:text-blue-400">
      🎯 <strong>{platform}</strong> meeting detected — ready to record.
    </div>
  )
}
