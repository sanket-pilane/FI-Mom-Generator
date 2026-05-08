import { CheckCircle2, LayoutTemplate } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { MOM_TEMPLATES } from '../utils/momTemplates'
import { useMOMTemplateStore } from '../store/momTemplateStore'

export default function MOMTemplatesPage() {
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)
  const setSelectedTemplateId = useMOMTemplateStore(s => s.setSelectedTemplateId)

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="shrink-0 border-b border-border bg-card px-6 py-4">
        <div className="flex items-center gap-2">
          <LayoutTemplate className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-semibold">MOM Templates</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Choose the default structure Gemini should follow while generating MOMs.</p>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-6 py-5">
        <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-2">
          {MOM_TEMPLATES.map(template => {
            const selected = selectedTemplateId === template.id
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => setSelectedTemplateId(template.id)}
                className={`rounded-lg border bg-card p-4 text-left shadow-sm transition hover:border-primary/50 ${selected ? 'border-primary ring-2 ring-primary/20' : 'border-border'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{template.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{template.description}</p>
                  </div>
                  {selected && <CheckCircle2 className="h-5 w-5 text-primary" />}
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {template.agendaFocus.map(item => (
                    <Badge key={item} variant="secondary" className="rounded-md">{item}</Badge>
                  ))}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
