import { CheckCircle2, LayoutTemplate } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { MOM_TEMPLATES } from '../utils/momTemplates'
import { useMOMTemplateStore } from '../store/momTemplateStore'

export default function MOMTemplatesPage() {
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)
  const setSelectedTemplateId = useMOMTemplateStore(s => s.setSelectedTemplateId)

  return (
    <div className="page-shell flex h-full min-h-0 flex-col">
      <div className="glass shrink-0 border-b border-border/50 px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
            <LayoutTemplate className="h-5 w-5" />
          </div>
          <div>
            <h1 className="panel-title text-2xl font-bold text-foreground/90">MOM Templates</h1>
            <p className="text-sm text-muted-foreground/80">Choose the default structure Gemini should follow while generating MOMs.</p>
          </div>
        </div>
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
                className={`group relative overflow-hidden rounded-[1.5rem] border p-5 text-left transition-all duration-300 shadow-hover-lift ${selected ? 'border-primary ring-1 ring-primary/30 bg-primary/5' : 'premium-glass hover:bg-muted/24'}`}
              >
                {selected && <div className="absolute left-0 top-0 h-full w-1.5 bg-primary" />}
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
