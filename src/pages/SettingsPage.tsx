import { useEffect, useState } from 'react'
import { Bot, Check, CheckCircle2, Eye, EyeOff, Mic2, MonitorCog, Palette, Plug, RefreshCw, Settings, XCircle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useSettingsStore, type AppTheme, type LLMProvider } from '../store/settingsStore'
import { normalizeApiKeyInput } from '../utils/apiKeys'

type SettingsTab = 'general' | 'ai' | 'audio' | 'meeting' | 'integrations' | 'appearance'

interface RuntimeDiagnostics {
  webview2_found: boolean
  webview2_path: string | null
  microphone_found: boolean
  microphone_name: string | null
  output_device_count: number
  output_devices: string[]
  microphone_note: string
}

const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Settings }> = [
  { id: 'general', label: 'General', icon: Settings },
  { id: 'ai', label: 'AI', icon: Bot },
  { id: 'audio', label: 'Audio', icon: Mic2 },
  { id: 'meeting', label: 'Meeting', icon: MonitorCog },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'appearance', label: 'Appearance', icon: Palette },
]

const themes: Array<{ value: AppTheme; label: string; description: string }> = [
  { value: 'light', label: 'Light', description: 'Clean daytime workspace' },
  { value: 'dark', label: 'Dark', description: 'Slate meeting tool palette' },
  { value: 'purple', label: 'Purple Pro', description: 'Dark with stronger violet accents' },
]

export default function SettingsPage() {
  const settings = useSettingsStore()
  const [activeTab, setActiveTab] = useState<SettingsTab>('general')
  const [showDg, setShowDg] = useState(false)
  const [showGemini, setShowGemini] = useState(false)
  const [showGroq, setShowGroq] = useState(false)
  const [saved, setSaved] = useState(false)
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('')
  const [localTerms, setLocalTerms] = useState(settings.domainTerms.join(', '))
  const [localGeminiKey, setLocalGeminiKey] = useState(settings.geminiApiKey)
  const [localGroqKey, setLocalGroqKey] = useState(settings.groqApiKey)
  const [localDgKey, setLocalDgKey] = useState(settings.deepgramApiKey)
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnostics | null>(null)
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false)

  const handleSave = () => {
    settings.updateSettings({
      domainTerms: localTerms.split(',').map(t => t.trim()).filter(Boolean)
    })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const loadDiagnostics = async () => {
    setDiagnosticsLoading(true)
    try {
      const { invoke, isTauri } = await import('@tauri-apps/api/core')
      if (!isTauri()) {
        setDiagnostics({
          webview2_found: true,
          webview2_path: 'Browser preview',
          microphone_found: Boolean(navigator.mediaDevices),
          microphone_name: 'Browser microphone permission required',
          output_device_count: 0,
          output_devices: [],
          microphone_note: 'In browser preview, allow microphone access when prompted.',
        })
        return
      }

      setDiagnostics(await invoke<RuntimeDiagnostics>('get_runtime_diagnostics'))
    } catch (err) {
      console.error('Failed to load runtime diagnostics:', err)
      setDiagnostics(null)
    } finally {
      setDiagnosticsLoading(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'audio' && !diagnostics && !diagnosticsLoading) {
      loadDiagnostics()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab])

  return (
    <div className="h-full overflow-auto bg-background">
      <div className="mx-auto w-full max-w-5xl space-y-5 px-6 py-6">
        <div>
          <h1 className="text-xl font-semibold">Settings</h1>
          <p className="text-sm text-muted-foreground">Grouped controls for recording, AI, meeting defaults, and appearance.</p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {tabs.map(tab => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors ${active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            )
          })}
        </div>

        {activeTab === 'general' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">General</CardTitle>
              <CardDescription>App behavior that applies to every meeting.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label>Auto-start on meeting detection</Label>
                  <p className="text-xs text-muted-foreground">Open setup dialog when Zoom or Teams is detected.</p>
                </div>
                <Switch checked={settings.autoStart} onCheckedChange={v => settings.updateSettings({ autoStart: v })} />
              </div>
              <Separator />
              <div className="space-y-1.5">
                <Label>Language</Label>
                <select
                  value={settings.language}
                  onChange={e => settings.updateSettings({ language: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="en-IN">English (Indian)</option>
                  <option value="multi">Hinglish / Auto-detect</option>
                  <option value="en">English (US/UK)</option>
                </select>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'ai' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">AI</CardTitle>
              <CardDescription>Configure AI providers for transcript repair, MOM generation, and meeting chat.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>AI Provider</Label>
                <select
                  value={settings.llmProvider}
                  onChange={e => settings.updateSettings({ llmProvider: e.target.value as LLMProvider })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="groq">Groq</option>
                </select>
                <p className="text-xs text-muted-foreground">Active provider used for all AI features. Configure both keys to switch freely.</p>
              </div>
              <Separator />
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Gemini</p>
              <SecretInput
                label="Gemini API Key"
                placeholder="AIza..."
                value={localGeminiKey}
                visible={showGemini}
                onToggle={() => setShowGemini(!showGemini)}
                onChange={setLocalGeminiKey}
                onBlur={() => settings.updateSettings({
                  geminiApiKey: normalizeApiKeyInput(localGeminiKey, ['VITE_GEMINI_API_KEY', 'GEMINI_API_KEY'])
                })}
              />
              <Separator />
              <div className="space-y-1.5">
                <Label>Gemini model</Label>
                <input
                  list="gemini-models"
                  value={settings.geminiModel}
                  onChange={e => settings.updateSettings({ geminiModel: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="e.g. gemini-2.5-flash"
                />

                <datalist id="gemini-models">
                  <option value="gemini-2.5-flash" />
                  <option value="gemini-2.5-pro" />
                  <option value="gemini-2.5-flash-lite" />
                  <option value="gemini-2.5-flash-preview-04-17" />
                  <option value="gemini-2.0-flash" />
                  <option value="gemini-2.0-flash-lite" />
                  <option value="gemini-1.5-flash" />
                  <option value="gemini-1.5-pro" />
                  <option value="gemini-3.0-flash" />
                  <option value="gemini-3.1-flash-preview" />
                  <option value="gemini-3.5-flash" />
                </datalist>
                <p className="text-xs text-muted-foreground">Type or select a model ID. Used for transcript repair, MOM generation, and summaries.</p>
              </div>
              <Separator />
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Groq</p>
              <SecretInput
                label="Groq API Key"
                placeholder="gsk_..."
                value={localGroqKey}
                visible={showGroq}
                onToggle={() => setShowGroq(!showGroq)}
                onChange={setLocalGroqKey}
                onBlur={() => settings.updateSettings({
                  groqApiKey: normalizeApiKeyInput(localGroqKey, ['VITE_GROQ_API_KEY', 'GROQ_API_KEY'])
                })}
              />
              <Separator />
              <div className="space-y-1.5">
                <Label>Groq model</Label>
                <input
                  list="groq-models"
                  value={settings.groqModel}
                  onChange={e => settings.updateSettings({ groqModel: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="e.g. llama-3.3-70b-versatile"
                />
                <datalist id="groq-models">
                  <option value="llama-3.3-70b-versatile" />
                  <option value="llama-3.1-70b-versatile" />
                  <option value="llama-3.1-8b-instant" />
                  <option value="mixtral-8x7b-32768" />
                  <option value="gemma2-9b-it" />
                </datalist>
                <p className="text-xs text-muted-foreground">Type or select a Groq model ID.</p>
              </div>
              <Separator />
              <div className="space-y-1.5">
                <Label>Domain terms</Label>
                <Input value={localTerms} onChange={e => setLocalTerms(e.target.value)} placeholder="FSD, BRD, KYC, NSDL, Zoho" />
                <p className="text-xs text-muted-foreground">Used for Deepgram keyword boosting and AI correction context.</p>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'audio' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Audio</CardTitle>
              <CardDescription>Transcription stream and confidence controls.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <SecretInput
                label="Deepgram API Key"
                placeholder="dg_..."
                value={localDgKey}
                visible={showDg}
                onToggle={() => setShowDg(!showDg)}
                onChange={setLocalDgKey}
                onBlur={() => settings.updateSettings({
                  deepgramApiKey: normalizeApiKeyInput(localDgKey, ['VITE_DEEPGRAM_API_KEY', 'DEEPGRAM_API_KEY'])
                })}
              />
              <Separator />
              <div className="space-y-3 rounded-lg border border-border bg-background p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Label>Runtime requirements</Label>
                    <p className="text-xs text-muted-foreground">Checks the installed machine for audio access and WebView2.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={loadDiagnostics} disabled={diagnosticsLoading}>
                    <RefreshCw className={`h-3.5 w-3.5 ${diagnosticsLoading ? 'animate-spin' : ''}`} />
                    Check
                  </Button>
                </div>

                {diagnostics ? (
                  <div className="space-y-2 text-sm">
                    <DiagnosticRow
                      ok={diagnostics.webview2_found}
                      label="WebView2 runtime"
                      detail={diagnostics.webview2_path || 'Not found in common install paths'}
                    />
                    <DiagnosticRow
                      ok={diagnostics.microphone_found}
                      label="Microphone"
                      detail={diagnostics.microphone_name || 'No default microphone detected'}
                    />
                    <DiagnosticRow
                      ok={diagnostics.output_device_count > 0}
                      label="Speaker/system audio"
                      detail={`${diagnostics.output_device_count} output device(s) detected`}
                    />
                    {diagnostics.output_devices.length > 0 && (
                      <div className="max-h-24 overflow-y-auto rounded-md border border-border bg-card p-2 text-xs text-muted-foreground">
                        {diagnostics.output_devices.map(device => (
                          <div key={device} className="truncate">{device}</div>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">{diagnostics.microphone_note}</p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Run the check on the installed app to verify machine access.</p>
                )}
              </div>
              <Separator />
              <div className="space-y-1.5">
                <Label>Confidence threshold: {settings.confidenceThreshold}</Label>
                <input
                  type="range"
                  min="0.5"
                  max="1"
                  step="0.05"
                  value={settings.confidenceThreshold}
                  onChange={e => settings.updateSettings({ confidenceThreshold: parseFloat(e.target.value) })}
                  className="w-full"
                />
                <p className="text-xs text-muted-foreground">Words below this score are flagged in the transcript.</p>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'meeting' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Meeting</CardTitle>
              <CardDescription>Default attendees are pre-filled in setup for recurring meetings.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input placeholder="Name" value={newName} onChange={e => setNewName(e.target.value)} />
                <Input placeholder="Role" value={newRole} onChange={e => setNewRole(e.target.value)} className="w-36" />
                <Button variant="outline" onClick={() => {
                  if (newName.trim()) {
                    settings.updateSettings({
                      defaultAttendees: [...settings.defaultAttendees, { name: newName.trim(), role: newRole.trim() }]
                    })
                    setNewName('')
                    setNewRole('')
                  }
                }}>Add</Button>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-background/60 p-2">
                <div className="flex flex-wrap gap-1.5">
                  {settings.defaultAttendees.map((attendee, index) => (
                    <Badge
                      key={`${attendee.name}-${index}`}
                      variant="secondary"
                      className="cursor-pointer rounded-md"
                      onClick={() => settings.updateSettings({
                        defaultAttendees: settings.defaultAttendees.filter((_, attendeeIndex) => attendeeIndex !== index)
                      })}
                    >
                      {attendee.name} {attendee.role && `- ${attendee.role}`} x
                    </Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'integrations' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Integrations</CardTitle>
              <CardDescription>Connectors for meeting platforms and exports can live here as Phase 2 grows.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {['Zoom', 'Google Meet', 'Microsoft Teams', 'Export targets'].map(name => (
                <div key={name} className="rounded-lg border border-border bg-background p-3">
                  <div className="text-sm font-medium">{name}</div>
                  <p className="mt-1 text-xs text-muted-foreground">Ready for future integration settings.</p>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {activeTab === 'appearance' && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Appearance</CardTitle>
              <CardDescription>Choose the workspace theme.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              {themes.map(theme => {
                const active = settings.theme === theme.value
                return (
                  <button
                    key={theme.value}
                    type="button"
                    onClick={() => settings.updateSettings({ theme: theme.value })}
                    className={`rounded-lg border p-4 text-left transition ${active ? 'border-primary bg-primary/10 ring-2 ring-primary/30' : 'border-border bg-background hover:bg-muted'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-medium">{theme.label}</div>
                      {active && <Check className="h-4 w-4 text-primary" />}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{theme.description}</p>
                  </button>
                )
              })}
            </CardContent>
          </Card>
        )}

        <Button onClick={handleSave} className="w-full sm:w-auto">
          {saved ? 'Saved' : 'Save Settings'}
        </Button>
      </div>
    </div>
  )
}

function DiagnosticRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2">
      <span className="flex min-w-0 items-center gap-2">
        {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" />}
        <span className="font-medium">{label}</span>
      </span>
      <span className="min-w-0 truncate text-right text-xs text-muted-foreground">{detail}</span>
    </div>
  )
}

function SecretInput({
  label,
  placeholder,
  value,
  visible,
  onToggle,
  onChange,
  onBlur,
}: {
  label: string
  placeholder: string
  value: string
  visible: boolean
  onToggle: () => void
  onChange: (value: string) => void
  onBlur?: () => void
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input type={visible ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} onBlur={onBlur} placeholder={placeholder} />
        <Button variant="outline" size="icon" onClick={onToggle} title={visible ? 'Hide key' : 'Show key'}>
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  )
}
