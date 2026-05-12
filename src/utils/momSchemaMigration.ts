// Shared persist-layer migration for old MOM schema (flat meetingTitle/pointsDiscussed/actionItemsVendor)
// → new schema (metadata/key_discussions/action_items[].group).
// Imported by momStore.ts and momArchiveStore.ts. Pure function, no side effects.
// Returns the input unchanged if it already has a `metadata` field (new schema) or is null/undefined.

export function migrateOldMOMSchema(value: any) {
  try {
    if (!value || value.metadata) return value

    const vendorItems = Array.isArray(value.actionItemsVendor)
      ? value.actionItemsVendor.map((item: any, i: number) => ({
          serial: item?.serial ?? i + 1,
          task: item?.task ?? '',
          owner: item?.owner ?? '',
          group: 'Vendor/Dev Team',
          priority: migrateOldPriority(item?.priority),
          due_date: '',
        })).filter((item: any) => item.task)
      : []

    const clientItems = Array.isArray(value.actionItemsClient)
      ? value.actionItemsClient.map((item: any, i: number) => ({
          serial: item?.serial ?? i + 1,
          task: item?.task ?? '',
          owner: item?.owner ?? '',
          group: 'Client',
          priority: migrateOldPriority(item?.priority),
          due_date: '',
        })).filter((item: any) => item.task)
      : []

    return {
      metadata: {
        title: value.meetingTitle ?? '',
        meeting_type: '',
        date: value.meetingDate ?? '',
        date_time: value.meetingTime ?? '',
        mode: value.mode ?? '',
        meeting_recording: value.meetingRecording ?? '',
        duration: '',
        facilitator: '',
        attendees: Array.isArray(value.attendees) ? value.attendees : [],
      },
      executive_summary: '',
      agenda_items: Array.isArray(value.agenda) ? value.agenda : [],
      key_discussions: Array.isArray(value.pointsDiscussed)
        ? value.pointsDiscussed.map((p: any) => ({
            topic: p?.topic ?? '',
            summary: p?.discussion ?? '',
            outcome: p?.outcome ?? '',
          })).filter((d: any) => d.topic || d.summary)
        : [],
      decisions: Array.isArray(value.decisions)
        ? value.decisions.map((d: any) => ({
            decision: d?.decision ?? '',
            decided_by: d?.owner ?? '',
            rationale: d?.reason ?? '',
          })).filter((d: any) => d.decision)
        : [],
      action_items: [...vendorItems, ...clientItems].map((item, i) => ({ ...item, serial: i + 1 })),
      risks_and_concerns: [],
      next_steps: '',
      next_meeting: typeof value.nextMeetingDate === 'string' ? value.nextMeetingDate : null,
      low_confidence_items: [],
      clarification_questions: [],
    }
  } catch {
    // Malformed input — return null so caller can treat as missing MOM rather than crash
    return null
  }
}

export function migrateOldPriority(value: unknown): 'High' | 'Medium' | 'Low' {
  const t = (typeof value === 'string' ? value : '').toLowerCase()
  if (t === 'high') return 'High'
  if (t === 'low') return 'Low'
  return 'Medium'
}
