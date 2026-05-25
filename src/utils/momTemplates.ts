export interface MOMTemplate {
  id: string
  name: string
  description: string
  agendaFocus: string[]
  outputGuidance: string
}

export const MOM_TEMPLATES: MOMTemplate[] = [
  {
    id: 'operation-team-doubts',
    name: 'Operation Team Doubts',
    description: 'Default Meeting 360 format based on operation team doubt-resolution meetings.',
    agendaFocus: [
      'Clarification on missing fields',
      'Opportunity creation workflow',
      'Transaction execution process',
      'Order status management',
      'Manual versus automatic updates',
    ],
    outputGuidance: [
      'Use the attached default MOM format: Meeting Details header, agenda list, Points Discussed with topic/discussion/outcome, Decisions, and action items grouped by team.',
      'Keep Meeting date and time, Mode, and Meeting Recording as "-" when not provided.',
      'For action items, use serial number, task, Owner label, and lowercase priority text where the source indicates it.',
      'Prefer Operations Team as owner for module/process decisions when individual ownership is unclear.',
    ].join(' '),
  },
  {
    id: 'client-review',
    name: 'Client Review',
    description: 'Client-facing progress, blockers, decisions, and ownership.',
    agendaFocus: ['Project status', 'Client feedback', 'Risks', 'Decisions', 'Next steps'],
    outputGuidance: 'Prioritize client-visible decisions, pending approvals, risks, and clear separation of client versus vendor action items.',
  },
  {
    id: 'sprint-review',
    name: 'Sprint Review',
    description: 'Delivery review with completed work, demos, blockers, and sprint actions.',
    agendaFocus: ['Sprint goals', 'Completed work', 'Demo feedback', 'Bugs and blockers', 'Next sprint actions'],
    outputGuidance: 'Emphasize completed work, demo feedback, unresolved bugs, blockers, product decisions, and next sprint action ownership.',
  },
  {
    id: 'internal-standup',
    name: 'Internal Standup',
    description: 'Short internal update focused on progress, blockers, and immediate actions.',
    agendaFocus: ['Yesterday / previous progress', 'Today / next work', 'Blockers', 'Dependencies'],
    outputGuidance: 'Keep the MOM concise. Focus on blockers, dependencies, urgent priorities, and immediate owner-specific actions.',
  },
  {
    id: 'board-meeting',
    name: 'Board Meeting',
    description: 'Formal governance format for strategic decisions and approvals.',
    agendaFocus: ['Strategic updates', 'Financial / operational review', 'Approvals', 'Risks', 'Governance actions'],
    outputGuidance: 'Use formal language. Emphasize decisions, approval rationale, risks, owners, and follow-up governance actions.',
  },
]

export const DEFAULT_MOM_TEMPLATE_ID = 'operation-team-doubts'

export function getMOMTemplate(id: string) {
  return MOM_TEMPLATES.find(template => template.id === id) ?? MOM_TEMPLATES[0]
}
