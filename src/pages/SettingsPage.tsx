import { type ReactNode, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Bot, Check, CheckCircle2, ExternalLink, Eye, EyeOff, Keyboard, Loader2, Mic2, MonitorCog, Palette, Plug, RefreshCw, Settings, Sheet, XCircle, Video, Users, Trash2, Edit2, PlusCircle } from 'lucide-react'
import { testConnection } from '../utils/integrations/sheetsAdapter'
import { testConnection as testZohoConnection, clearTokenCache, type ZohoUser } from '../utils/zohoMeetingClient'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { PremiumSelect } from '../components/ui/premium-select'
import { Separator } from '@/components/ui/separator'
import { useSettingsStore, type AppTheme, type LLMProvider, type SavedParticipant } from '../store/settingsStore'
import { normalizeApiKeyInput } from '../utils/apiKeys'
import VoiceEnrollment from '../components/VoiceEnrollment'
import { useAuthStore } from '../store/authStore'


type SettingsTab = 'general' | 'ai' | 'audio' | 'meeting' | 'integrations' | 'appearance' | 'directory'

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
  { id: 'directory', label: 'Directory', icon: Users },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'appearance', label: 'Appearance', icon: Palette },
]


const themes: Array<{ value: AppTheme; label: string; description: string }> = [
  { value: 'light', label: 'Light', description: 'Clean daytime workspace' },
  { value: 'dark', label: 'Dark', description: 'Slate meeting tool palette' },
  { value: 'purple', label: 'Purple Pro', description: 'Dark with stronger violet accents' },
  { value: 'meeting360', label: 'Meeting360', description: 'Official navy blue brand palette' },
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

  // My Profile state
  const auth = useAuthStore()
  const [profileName, setProfileName] = useState(settings.userProfile?.name || '')
  const [profileEmail, setProfileEmail] = useState(settings.userProfile?.email || '')

  // Sync profile details if store updates
  useEffect(() => {
    setProfileName(settings.userProfile?.name || '')
    setProfileEmail(settings.userProfile?.email || '')
  }, [settings.userProfile])

  // Sync from Auth Store if profile is empty
  useEffect(() => {
    if (!settings.userProfile?.name && auth.user?.user_metadata?.full_name) {
      const name = auth.user.user_metadata.full_name
      const email = auth.user.email || settings.userProfile?.email || ''
      settings.updateSettings({ userProfile: { name, email } })
    }
  }, [auth.user, settings])

  // Saved Participants state
  const [newPartName, setNewPartName] = useState('')
  const [newPartRole, setNewPartRole] = useState('')
  const [newPartEmail, setNewPartEmail] = useState('')

  // Editing state for saved participants
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [editingRole, setEditingRole] = useState('')
  const [editingEmail, setEditingEmail] = useState('')

  const handleAddParticipant = () => {
    if (!newPartName.trim()) {
      toast.error('Name is required')
      return
    }
    if (newPartEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newPartEmail.trim())) {
      toast.error('Please enter a valid email address')
      return
    }
    const newParticipant: SavedParticipant = {
      id: crypto.randomUUID(),
      name: newPartName.trim(),
      role: newPartRole.trim(),
      email: newPartEmail.trim(),
    }
    settings.updateSettings({
      savedParticipants: [...(settings.savedParticipants || []), newParticipant]
    })
    setNewPartName('')
    setNewPartRole('')
    setNewPartEmail('')
    toast.success('Participant added successfully')
  }

  const handleDeleteParticipant = (id: string) => {
    settings.updateSettings({
      savedParticipants: (settings.savedParticipants || []).filter(p => p.id !== id)
    })
    toast.success('Participant deleted')
  }

  const handleStartEdit = (p: SavedParticipant) => {
    setEditingId(p.id)
    setEditingName(p.name)
    setEditingRole(p.role)
    setEditingEmail(p.email)
  }

  const handleCancelEdit = () => {
    setEditingId(null)
  }

  const handleSaveEdit = (id: string) => {
    if (!editingName.trim()) {
      toast.error('Name is required')
      return
    }
    if (editingEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editingEmail.trim())) {
      toast.error('Please enter a valid email address')
      return
    }
    settings.updateSettings({
      savedParticipants: (settings.savedParticipants || []).map(p =>
        p.id === id ? { ...p, name: editingName.trim(), role: editingRole.trim(), email: editingEmail.trim() } : p
      )
    })
    setEditingId(null)
    toast.success('Participant updated')
  }


  const handleSave = () => {
    settings.updateSettings({
      domainTerms: localTerms.split(',').map(t => t.trim()).filter(Boolean)
    })
    setSaved(true)
    toast.success('Settings saved', { description: 'Your changes have been applied.' })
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
    <div className="page-shell h-full overflow-auto">
      <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-8">
        <div>
          <h1 className="panel-title text-3xl font-bold text-foreground/92">Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground/80">Grouped controls for recording, AI, meeting defaults, and appearance.</p>
        </div>

        <div className="glass flex flex-wrap gap-2 rounded-[1.35rem] border border-border/50 p-1.5 shadow-soft">
          {tabs.map(tab => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex h-10 items-center gap-2.5 rounded-xl px-4 text-sm font-medium transition-all duration-300 ${active ? 'border border-primary/20 bg-background/90 text-foreground shadow-soft' : 'border border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                  }`}
              >
                <Icon className={`h-4 w-4 transition-transform duration-300 ${active ? 'text-primary scale-110' : ''}`} />
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="mt-8 space-y-8 pb-10">
          {activeTab === 'general' && (
            <div className="space-y-6">
              <Card className="premium-glass">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg tracking-tight">General</CardTitle>
                  <CardDescription>App behavior that applies to every meeting.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex items-center justify-between gap-4 rounded-xl border border-border/40 bg-card/30 p-4 transition-colors hover:bg-card/60">
                    <div>
                      <Label className="text-base cursor-pointer" onClick={() => settings.updateSettings({ autoStart: !settings.autoStart })}>Auto-start on meeting detection</Label>
                      <p className="text-sm text-muted-foreground/80 mt-1">Open setup dialog when Zoom or Teams is detected.</p>
                    </div>
                    <Switch checked={settings.autoStart} onCheckedChange={v => settings.updateSettings({ autoStart: v })} className="data-[state=checked]:bg-primary shadow-soft" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Language</Label>
                    <PremiumSelect
                      value={settings.language}
                      onChange={e => settings.updateSettings({ language: e.target.value })}
                    >
                      <option value="en-IN">English (Indian)</option>
                      <option value="multi">Hinglish / Auto-detect</option>
                      <option value="en">English (US/UK)</option>
                    </PremiumSelect>
                  </div>
                </CardContent>
              </Card>

              <Card className="premium-glass">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg tracking-tight flex items-center gap-2">
                    <Keyboard className="h-5 w-5 text-primary" /> Keyboard Shortcuts
                  </CardTitle>
                  <CardDescription>Global hotkeys to control recording, menus, and views from anywhere.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      { keys: ['Alt', 'R'], desc: 'Start / Stop recording' },
                      { keys: ['Alt', 'M'], desc: 'Toggle microphone mute' },
                      { keys: ['Alt', 'S'], desc: 'Toggle system audio mute' },
                      { keys: ['Alt', 'B'], desc: 'Toggle sidebar menu' },
                      { keys: ['Alt', 'N'], desc: 'Open setup / New meeting' },
                      { keys: ['Alt', ','], desc: 'Navigate to settings' },
                    ].map(shortcut => (
                      <div key={shortcut.desc} className="flex items-center justify-between p-3 rounded-xl border border-border/40 bg-card/30">
                        <span className="text-sm font-medium text-foreground/90">{shortcut.desc}</span>
                        <div className="flex gap-1.5">
                          {shortcut.keys.map(k => (
                            <kbd key={k} className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border border-border/70 bg-muted px-1.5 font-mono text-[10px] font-semibold text-muted-foreground shadow-sm">
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

        {activeTab === 'ai' && (
          <Card className="premium-glass">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg tracking-tight">AI</CardTitle>
              <CardDescription>Configure AI providers for transcript repair, MOM generation, and meeting chat.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 xl:grid-cols-2">
                <ProviderPanel
                  title="Google Gemini"
                  provider="gemini"
                  activeProvider={settings.llmProvider}
                  description="Balanced default for transcript repair and meeting summaries."
                  onActivate={(provider) => settings.updateSettings({ llmProvider: provider })}
                >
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
                  <div className="space-y-1.5">
                    <Label>Generation model</Label>
                    <input
                      list="gemini-models"
                      value={settings.geminiModel}
                      onChange={e => settings.updateSettings({ geminiModel: e.target.value })}
                      className="w-full rounded-xl border border-input bg-background/70 px-3 py-2 text-sm"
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
                    </datalist>
                    <p className="text-xs text-muted-foreground">MOM generation, meeting summaries, and AI chat.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Repair model</Label>
                    <input
                      list="gemini-repair-models"
                      value={settings.geminiRepairModel}
                      onChange={e => settings.updateSettings({ geminiRepairModel: e.target.value })}
                      className="w-full rounded-xl border border-input bg-background/70 px-3 py-2 text-sm"
                      placeholder="e.g. gemini-2.5-flash-lite"
                    />
                    <datalist id="gemini-repair-models">
                      <option value="gemini-2.5-flash-lite" />
                      <option value="gemini-2.5-flash" />
                      <option value="gemini-2.0-flash-lite" />
                      <option value="gemini-2.0-flash" />
                      <option value="gemini-1.5-flash" />
                    </datalist>
                    <p className="text-xs text-muted-foreground">Live transcript repair and post-stop finalize pass. Lighter = faster + cheaper.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Live voice model</Label>
                    <input
                      list="gemini-live-models"
                      value={settings.geminiLiveModel}
                      onChange={e => settings.updateSettings({ geminiLiveModel: e.target.value })}
                      className="w-full rounded-xl border border-input bg-background/70 px-3 py-2 text-sm"
                      placeholder="e.g. gemini-2.5-flash-native-audio-preview-12-2025"
                    />
                    <datalist id="gemini-live-models">
                      <option value="gemini-2.5-flash-native-audio-preview-12-2025" />
                      <option value="gemini-2.5-flash-native-audio-preview-09-2025" />
                      <option value="gemini-3.1-flash-live-preview" />
                    </datalist>
                    <p className="text-xs text-muted-foreground">Used by the voice-based Gemini Live assistant in opened meeting history pages.</p>
                  </div>
                </ProviderPanel>

                <ProviderPanel
                  title="Groq"
                  provider="groq"
                  activeProvider={settings.llmProvider}
                  description="Fast alternate path for meeting chat and generation."
                  onActivate={(provider) => settings.updateSettings({ llmProvider: provider })}
                >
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
                  <div className="space-y-1.5">
                    <Label>Generation model</Label>
                    <input
                      list="groq-models"
                      value={settings.groqModel}
                      onChange={e => settings.updateSettings({ groqModel: e.target.value })}
                      className="w-full rounded-xl border border-input bg-background/70 px-3 py-2 text-sm"
                      placeholder="e.g. llama-3.3-70b-versatile"
                    />
                    <datalist id="groq-models">
                      <option value="llama-3.3-70b-versatile" />
                      <option value="llama-3.1-70b-versatile" />
                      <option value="mixtral-8x7b-32768" />
                      <option value="gemma2-9b-it" />
                    </datalist>
                    <p className="text-xs text-muted-foreground">MOM generation, summaries, and AI chat.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Repair model</Label>
                    <input
                      list="groq-repair-models"
                      value={settings.groqRepairModel}
                      onChange={e => settings.updateSettings({ groqRepairModel: e.target.value })}
                      className="w-full rounded-xl border border-input bg-background/70 px-3 py-2 text-sm"
                      placeholder="e.g. llama-3.1-8b-instant"
                    />
                    <datalist id="groq-repair-models">
                      <option value="llama-3.1-8b-instant" />
                      <option value="llama-3.3-70b-versatile" />
                      <option value="gemma2-9b-it" />
                    </datalist>
                    <p className="text-xs text-muted-foreground">Live transcript repair. Fast 8B model recommended.</p>
                  </div>
                </ProviderPanel>
              </div>

              <div className="space-y-1.5">
                <Label>Domain terms</Label>
                <Input value={localTerms} onChange={e => setLocalTerms(e.target.value)} placeholder="FSD, BRD, KYC, NSDL, Zoho" />
                <p className="text-xs text-muted-foreground">Used for Deepgram keyword boosting and AI correction context.</p>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'audio' && (
          <div className="space-y-6">
            <Card className="premium-glass">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg tracking-tight">Audio</CardTitle>
                <CardDescription>Transcription stream and confidence controls.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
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
            <VoiceEnrollment />
          </div>
        )}

        {activeTab === 'meeting' && (
          <Card className="premium-glass">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg tracking-tight">Meeting</CardTitle>
              <CardDescription>Default attendees are pre-filled in setup for recurring meetings.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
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
          <div className="grid gap-6">
            <SheetsIntegrationCard />
            <ZohoMeetingIntegrationCard />
            <Card className="border-border/30 bg-muted/10 opacity-70">
              <CardHeader className="pb-4">
                <CardTitle className="text-base font-semibold text-foreground">Roadmap</CardTitle>
                <CardDescription>More integrations on the roadmap.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                {['Slack', 'Linear / Jira', 'Notion', 'Calendar'].map(name => (
                  <div key={name} className="group relative overflow-hidden rounded-xl border border-border/40 bg-card/30 p-4 opacity-60 transition-all duration-300 hover:opacity-80 hover:bg-card/50">
                    <div className="absolute left-0 top-0 h-full w-1 bg-muted-foreground/20" />
                    <div className="pl-2 text-sm font-semibold">{name}</div>
                    <p className="mt-1 pl-2 text-xs text-muted-foreground">Planned.</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'directory' && (
          <div className="space-y-6">
            <Card className="premium-glass">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg tracking-tight flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" /> My Profile
                </CardTitle>
                <CardDescription>
                  Your details are automatically injected as the Host/Presenter when setting up meetings.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="profile-name">Full Name</Label>
                    <Input
                      id="profile-name"
                      placeholder="e.g. John Doe"
                      value={profileName}
                      onChange={e => {
                        setProfileName(e.target.value)
                        settings.updateSettings({ userProfile: { name: e.target.value, email: profileEmail } })
                      }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="profile-email">Email Address</Label>
                    <Input
                      id="profile-email"
                      type="email"
                      placeholder="e.g. john@company.com"
                      value={profileEmail}
                      onChange={e => {
                        setProfileEmail(e.target.value)
                        settings.updateSettings({ userProfile: { name: profileName, email: e.target.value } })
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="premium-glass">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg tracking-tight">Saved Participants</CardTitle>
                <CardDescription>
                  Keep a list of regular meeting attendees. They will appear as autocomplete options during meeting setup.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex flex-col gap-3 rounded-xl border border-border/40 bg-card/25 p-4 sm:flex-row sm:items-end">
                  <div className="flex-1 space-y-1.5">
                    <Label htmlFor="part-name">Name</Label>
                    <Input
                      id="part-name"
                      placeholder="e.g. Sanket Pilane"
                      value={newPartName}
                      onChange={e => setNewPartName(e.target.value)}
                    />
                  </div>
                  <div className="w-full sm:w-36 space-y-1.5">
                    <Label htmlFor="part-role">Role</Label>
                    <Input
                      id="part-role"
                      placeholder="e.g. Developer"
                      value={newPartRole}
                      onChange={e => setNewPartRole(e.target.value)}
                    />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <Label htmlFor="part-email">Email</Label>
                    <Input
                      id="part-email"
                      type="email"
                      placeholder="e.g. sanket@domain.com"
                      value={newPartEmail}
                      onChange={e => setNewPartEmail(e.target.value)}
                    />
                  </div>
                  <Button
                    onClick={handleAddParticipant}
                    className="h-10 shrink-0 gap-1 sm:w-auto"
                  >
                    <PlusCircle className="h-4 w-4" /> Add
                  </Button>
                </div>

                <div className="rounded-xl border border-border/40 overflow-hidden bg-background/30">
                  <div className="max-h-96 overflow-y-auto">
                    {(!settings.savedParticipants || settings.savedParticipants.filter(p => !p.hidden).length === 0) ? (
                      <div className="p-8 text-center text-sm text-muted-foreground">
                        No saved participants yet. Add some above.
                      </div>
                    ) : (
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-border/40 bg-muted/30">
                            <th className="p-3 font-semibold text-foreground/80">Name</th>
                            <th className="p-3 font-semibold text-foreground/80">Role</th>
                            <th className="p-3 font-semibold text-foreground/80">Email</th>
                            <th className="p-3 text-right font-semibold text-foreground/80">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/30">
                          {settings.savedParticipants.filter(p => !p.hidden).map(p => (
                            <tr key={p.id} className="hover:bg-card/25 transition-colors">
                              <td className="p-3 font-medium text-foreground/90">
                                {editingId === p.id ? (
                                  <Input
                                    size={30}
                                    value={editingName}
                                    onChange={e => setEditingName(e.target.value)}
                                    className="h-8 max-w-[200px]"
                                  />
                                ) : (
                                  p.name
                                )}
                              </td>
                              <td className="p-3">
                                {editingId === p.id ? (
                                  <Input
                                    value={editingRole}
                                    onChange={e => setEditingRole(e.target.value)}
                                    className="h-8 max-w-[120px]"
                                  />
                                ) : (
                                  p.role ? (
                                    <Badge variant="secondary" className="font-normal rounded-md">
                                      {p.role}
                                    </Badge>
                                  ) : (
                                    <span className="text-muted-foreground/50">—</span>
                                  )
                                )}
                              </td>
                              <td className="p-3 text-muted-foreground">
                                {editingId === p.id ? (
                                  <Input
                                    type="email"
                                    value={editingEmail}
                                    onChange={e => setEditingEmail(e.target.value)}
                                    className="h-8 max-w-[200px]"
                                  />
                                ) : (
                                  p.email || <span className="text-muted-foreground/30">No Email</span>
                                )}
                              </td>
                              <td className="p-3 text-right">
                                {editingId === p.id ? (
                                  <div className="flex justify-end gap-1.5">
                                    <Button
                                      size="sm"
                                      variant="default"
                                      onClick={() => handleSaveEdit(p.id)}
                                      className="h-8 px-2.5"
                                    >
                                      Save
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={handleCancelEdit}
                                      className="h-8 px-2.5"
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <div className="flex justify-end gap-1">
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => handleStartEdit(p)}
                                      className="h-8 w-8 hover:bg-muted"
                                      title="Edit"
                                    >
                                      <Edit2 className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => handleDeleteParticipant(p.id)}
                                      className="h-8 w-8 text-destructive hover:bg-destructive/5 hover:text-destructive"
                                      title="Delete"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'appearance' && (
          <Card className="premium-glass">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg tracking-tight">Appearance</CardTitle>
              <CardDescription>Choose the workspace theme.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              {themes.map(theme => {
                const active = settings.theme === theme.value
                return (
                  <button
                    key={theme.value}
                    type="button"
                    onClick={() => settings.updateSettings({ theme: theme.value })}
                    className={`group relative overflow-hidden rounded-xl border p-5 text-left transition-all duration-300 shadow-hover-lift ${active ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'border-border/50 bg-card/50 hover:bg-muted/30'
                      }`}
                  >
                    {active && <div className="absolute left-0 top-0 h-full w-1.5 bg-primary" />}
                    <div className="flex items-center justify-between gap-3 pl-1">
                      <div className="font-semibold tracking-tight">{theme.label}</div>
                      {active && <Check className="h-4 w-4 text-primary" />}
                    </div>
                    <p className="mt-1.5 pl-1 text-xs text-muted-foreground/80">{theme.description}</p>
                  </button>
                )
              })}
            </CardContent>
          </Card>
        )}

        <Button onClick={handleSave} className={`w-full sm:w-auto h-11 px-8 text-base shadow-hover-lift transition-all duration-300 ${saved ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/30' : 'shadow-primary/20'}`}>
          {saved ? <><Check className="h-4 w-4 mr-2" /> Saved</> : 'Save Settings'}
        </Button>
        </div>
      </div>
    </div>
  )
}

const APPS_SCRIPT_TEMPLATE = `// FI MOM → Google Sheets receiver. Paste into Apps Script bound to your sheet.
// Deploy: New deployment → Web app → Execute as: Me → Access: Anyone with the link.
// Copy the /exec URL and paste it into FI MOM Settings.
//
// Payload shape:
//   { meetingId, sheets: [ { tab: "Standups", rows: [...] }, { tab: "Action Items", rows: [...] }, ... ] }
//
// FI MOM pushes up to 5 tabs in a single call:
//   Standups, Action Items, Decisions, Key Discussions, Notes
// Each tab is created on first push if missing. Headers come from the keys of the first row.

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return reply({ ok: false, error: 'No POST body received' });
    }

    const data = JSON.parse(e.postData.contents);

    // Support both new multi-tab shape { sheets:[{tab,rows}] } and legacy { tab, rows }
    var pushes = [];
    if (Array.isArray(data.sheets)) {
      pushes = data.sheets;
    } else if (Array.isArray(data.rows)) {
      pushes = [{ tab: data.tab || 'Standups', rows: data.rows }];
    } else {
      return reply({ ok: false, error: 'Payload missing "sheets" array (or legacy "rows")' });
    }

    if (pushes.length === 0) return reply({ ok: false, error: 'No sheets to write' });

    Logger.log('FI MOM push: meetingId=' + data.meetingId + ', tabs=' + pushes.length);

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return reply({ ok: false, error: 'Script is not bound to a Spreadsheet. Open it from Sheets → Extensions → Apps Script.' });

    var totalRows = 0;
    var tabsWritten = [];

    pushes.forEach(function (push) {
      if (!push || !Array.isArray(push.rows) || push.rows.length === 0) return;
      var tabName = (push.tab || 'Standups').toString();
      var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);

      var headers = Object.keys(push.rows[0]);

      if (sheet.getLastRow() === 0) {
        sheet.appendRow(headers);
        sheet.getRange(1, 1, 1, headers.length)
          .setFontWeight('bold')
          .setBackground('#f1f5f9');
        sheet.setFrozenRows(1);
      }

      push.rows.forEach(function (row) {
        var values = headers.map(function (key) {
          var v = row[key];
          return v === null || v === undefined ? '' : v;
        });
        sheet.appendRow(values);
      });

      totalRows += push.rows.length;
      tabsWritten.push(tabName);
      Logger.log('  wrote ' + push.rows.length + ' rows to "' + tabName + '"');
    });

    SpreadsheetApp.flush();

    if (totalRows === 0) {
      return reply({ ok: false, error: 'No rows in any sheet' });
    }

    return reply({ ok: true, count: totalRows, tabs: tabsWritten, meetingId: data.meetingId || null });
  } catch (err) {
    Logger.log('FI MOM push ERROR: ' + (err && err.stack ? err.stack : err));
    return reply({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return reply({ ok: true, ping: true, info: 'FI MOM Sheets receiver — POST sheets array to push rows.' });
}

function reply(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`

function SheetsIntegrationCard() {
  const integ = useSettingsStore(s => s.sheetsIntegration)
  const update = useSettingsStore(s => s.updateSheetsIntegration)
  const [testing, setTesting] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [lastResult, setLastResult] = useState<{ ok: boolean; error?: string; details?: string; responseText?: string } | null>(null)

  const handleTest = async () => {
    if (!integ.webAppUrl.trim()) {
      toast.error('Web App URL is required')
      return
    }
    setTesting(true)
    setLastResult(null)
    const result = await testConnection({
      webAppUrl: integ.webAppUrl.trim(),
      hmacSecret: integ.hmacSecret.trim() || undefined,
    })
    setTesting(false)
    setLastResult(result)
    if (result.ok) {
      toast.success('Connection works', { description: 'Sample row appended. Verify on your sheet.' })
    } else {
      toast.error('Connection failed', { description: [result.error, result.details].filter(Boolean).join(' — ') })
    }
  }

  const copyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Clipboard write failed')
    }
  }

  return (
    <Card className="premium-glass">
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
              <Sheet className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg tracking-tight">Google Sheets</CardTitle>
              <CardDescription>Push transcript data to your sheet on demand from the MOM page.</CardDescription>
            </div>
          </div>
          <Switch
            checked={integ.enabled}
            onCheckedChange={enabled => update({ enabled })}
            aria-label="Enable Sheets integration"
            className="data-[state=checked]:bg-emerald-500 shadow-soft"
          />
        </div>
      </CardHeader>

      {integ.enabled && (
        <CardContent className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="sheets-url">Apps Script Web App URL</Label>
            <Input
              id="sheets-url"
              value={integ.webAppUrl}
              onChange={e => update({ webAppUrl: e.target.value })}
              placeholder="https://script.google.com/macros/s/.../exec"
              spellCheck={false}
            />
            <button
              type="button"
              onClick={() => setSetupOpen(open => !open)}
              className="self-start text-xs text-primary hover:underline"
            >
              {setupOpen ? 'Hide setup steps' : 'How do I create one? (5 min)'}
            </button>
          </div>

          {setupOpen && (
            <div className="rounded-lg border border-border bg-background p-3 text-xs leading-relaxed">
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>Open your Google Sheet (or create one).</li>
                <li>Click <strong>Extensions → Apps Script</strong>.</li>
                <li>Delete the placeholder code. Paste the template below.</li>
                <li>Click <strong>Deploy → New deployment</strong>. Type: <strong>Web app</strong>.</li>
                <li>Execute as: <strong>Me</strong>. Access: <strong>Anyone with the link</strong>.</li>
                <li>Click <strong>Deploy</strong>, authorize, copy the <strong>Web app URL</strong>, paste it above.</li>
                <li>Click <strong>Test connection</strong> below to verify.</li>
              </ol>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Apps Script template:</span>
                <Button variant="outline" size="sm" onClick={copyTemplate}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : null}
                  {copied ? 'Copied!' : 'Copy template'}
                </Button>
              </div>
              <pre className="mt-2 max-h-48 overflow-auto rounded bg-muted p-2 text-[11px] leading-snug">{APPS_SCRIPT_TEMPLATE}</pre>
            </div>
          )}

          <div className="rounded-lg border border-dashed border-border bg-background p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">What gets pushed</p>
            <p className="mt-1">Each push creates rows in up to 5 tabs (auto-created if missing):</p>
            <ul className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
              <li><strong>Standups</strong> — per attendee: yesterday, today, blockers, notes, task count</li>
              <li><strong>Action Items</strong> — task, owner, group, priority, due date, status</li>
              <li><strong>Decisions</strong> — decision, decided by, rationale</li>
              <li><strong>Key Discussions</strong> — topic, summary, outcome</li>
              <li className="sm:col-span-2"><strong>Notes</strong> — your in-app and extension notes with time + source</li>
            </ul>
            <p className="mt-2">Tabs with no data for a meeting are skipped automatically.</p>
            <p className="mt-2">Manual trigger only — push by clicking <strong>Push to Sheets</strong> on the MOM preview page after generating a MOM.</p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sheets-hmac">HMAC secret <span className="text-muted-foreground">(optional)</span></Label>
            <Input
              id="sheets-hmac"
              type="password"
              value={integ.hmacSecret}
              onChange={e => update({ hmacSecret: e.target.value })}
              placeholder="Shared secret used to sign each push"
              spellCheck={false}
            />
            <p className="text-[11px] text-muted-foreground">
              If set, the app sends an HMAC-SHA256 signature with each push. Your Apps Script can verify before appending.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleTest} disabled={testing || !integ.webAppUrl.trim()}>
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
              {testing ? 'Testing...' : 'Test connection'}
            </Button>
            {integ.webAppUrl.trim() && (
              <a
                href={integ.webAppUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Open URL <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {lastResult && (
            <div className={`rounded-lg border p-3 text-xs ${lastResult.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive/40 bg-destructive/10 text-destructive'}`}>
              <div className="flex items-center gap-1.5 font-semibold">
                {lastResult.ok
                  ? <><CheckCircle2 className="h-3.5 w-3.5" /> Success</>
                  : <><XCircle className="h-3.5 w-3.5" /> Failed: {lastResult.error}</>}
              </div>
              {lastResult.details && (
                <p className="mt-1 opacity-90">{lastResult.details}</p>
              )}
              {lastResult.responseText && (
                <details className="mt-2">
                  <summary className="cursor-pointer opacity-80">Raw response from script</summary>
                  <pre className="mt-1 max-h-40 overflow-auto rounded bg-background/60 p-2 text-[11px] leading-snug text-foreground">{lastResult.responseText.slice(0, 1000)}</pre>
                </details>
              )}
              <p className="mt-2 opacity-70">Open DevTools console (Ctrl+Shift+I) — every push is logged under <code>[FI-MOM Sheets]</code>.</p>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}

function DiagnosticRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border/40 bg-card/30 px-4 py-3 transition-colors hover:bg-card/60">
      <span className="flex min-w-0 items-center gap-2.5">
        {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" />}
        <span className="font-medium text-foreground/90">{label}</span>
      </span>
      <span className="min-w-0 truncate text-right text-xs font-medium text-muted-foreground/70">{detail}</span>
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

function ProviderPanel({
  title,
  description,
  provider,
  activeProvider,
  onActivate,
  children,
}: {
  title: string
  description: string
  provider: LLMProvider
  activeProvider: LLMProvider
  onActivate: (provider: LLMProvider) => void
  children: ReactNode
}) {
  const active = activeProvider === provider

  return (
    <div className={`rounded-[1.5rem] border p-4 transition-all duration-300 ${active ? 'border-primary/25 bg-primary/5 shadow-soft' : 'border-border/50 bg-card/35'}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="panel-title text-base font-semibold">{title}</div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
        </div>
        <Button variant={active ? 'default' : 'outline'} size="sm" onClick={() => onActivate(provider)}>
          {active ? 'Active' : 'Use'}
        </Button>
      </div>
      <div className="space-y-4">
        {children}
      </div>
    </div>
  )
}

function ZohoMeetingIntegrationCard() {
  const { zohoClientId, zohoClientSecret, zohoRefreshToken, zohoZsoid, updateSettings } = useSettingsStore()
  const [testing, setTesting] = useState(false)
  const [showSecret, setShowSecret] = useState(false)
  const [showRefresh, setShowRefresh] = useState(false)
  const [showSetup, setShowSetup] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; user?: ZohoUser; error?: string } | null>(null)

  const handleConnectAndTest = async () => {
    if (!zohoClientId.trim() || !zohoClientSecret.trim() || !zohoRefreshToken.trim()) {
      toast.error('Fill in Client ID, Client Secret, and Refresh Token first.')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const result = await testZohoConnection()
      setTesting(false)
      setTestResult(result)
      if (result.ok && result.user) {
        toast.success('Connected to Zoho Meeting!', {
          description: `Discovered Organisation ID: ${result.user.zsoid}`,
        })
      } else {
        toast.error('Connection failed', {
          description: result.error || 'Check details and try again',
        })
      }
    } catch (err) {
      setTesting(false)
      const errorMsg = err instanceof Error ? err.message : String(err)
      setTestResult({ ok: false, error: errorMsg })
      toast.error('Connection failed', { description: errorMsg })
    }
  }

  const handleDisconnect = () => {
    updateSettings({
      zohoRefreshToken: '',
      zohoZsoid: '',
    })
    clearTokenCache()
    setTestResult(null)
    toast.info('Disconnected from Zoho Meeting')
  }

  const openZohoConsole = async () => {
    try {
      const { open: openUrl } = await import('@tauri-apps/plugin-shell')
      await openUrl('https://api-console.zoho.in')
    } catch (err) {
      console.error('Failed to open URL in browser:', err)
      window.open('https://api-console.zoho.in', '_blank')
    }
  }

  const isConnected = !!zohoZsoid

  return (
    <Card className="premium-glass">
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isConnected
                ? 'bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400'
                : 'bg-muted text-muted-foreground'
            }`}>
              <Video className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg tracking-tight">Zoho Meeting</CardTitle>
                <div className="flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-background border border-border">
                  <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                  {isConnected ? 'Connected' : 'Not connected'}
                </div>
              </div>
              <CardDescription>
                Import scheduled meetings and participant lists directly from your Zoho Meeting organisation.
              </CardDescription>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="zoho-client-id">Client ID</Label>
            <Input
              id="zoho-client-id"
              value={zohoClientId}
              onChange={e => updateSettings({ zohoClientId: e.target.value })}
              placeholder="1000.XXXX..."
              spellCheck={false}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="zoho-client-secret">Client Secret</Label>
            <div className="flex gap-2">
              <Input
                id="zoho-client-secret"
                type={showSecret ? 'text' : 'password'}
                value={zohoClientSecret}
                onChange={e => updateSettings({ zohoClientSecret: e.target.value })}
                placeholder="••••••••••••••••"
                spellCheck={false}
                className="flex-1"
              />
              <Button variant="outline" size="icon" onClick={() => setShowSecret(s => !s)} className="shrink-0">
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="zoho-refresh-token">OAuth Refresh Token</Label>
          <div className="flex gap-2">
            <Input
              id="zoho-refresh-token"
              type={showRefresh ? 'text' : 'password'}
              value={zohoRefreshToken}
              onChange={e => updateSettings({ zohoRefreshToken: e.target.value })}
              placeholder="1000.XXXX..."
              spellCheck={false}
              className="flex-1"
            />
            <Button variant="outline" size="icon" onClick={() => setShowRefresh(s => !s)} className="shrink-0">
              {showRefresh ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
        </div>


        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setShowSetup(open => !open)}
            className="self-start text-xs text-primary hover:underline font-semibold"
          >
            {showSetup ? 'Hide setup steps' : 'How to get your credentials? (6 steps)'}
          </button>

          {showSetup && (
            <div className="rounded-lg border border-border bg-background p-3.5 text-xs leading-relaxed text-muted-foreground">
              <ol className="list-decimal space-y-2 pl-4">
                <li>
                  Open the Zoho API Console by clicking the button below or going to{' '}
                  <a href="https://api-console.zoho.in" target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    api-console.zoho.in
                  </a>.
                </li>
                <li>Click <strong>Add Client</strong> and select <strong>Server-based Applications</strong>.</li>
                <li>Enter client name, homepage URL (e.g. <code>http://localhost</code>), and redirect URI (e.g. <code>https://httpbin.org/get</code>). Click <strong>Create</strong>.</li>
                <li>Copy the generated <strong>Client ID</strong> and <strong>Client Secret</strong> into the fields above.</li>
                <li>
                  Switch to the <strong>Self-Client</strong> tab. Enter scope <code>ZohoMeeting.meeting.READ</code>, select the duration, and click <strong>Generate Code</strong>.
                </li>
                <li>
                  Exchange the generated authorization code for a refresh token by sending a POST request to:
                  <pre className="mt-1.5 overflow-x-auto rounded border border-border bg-muted/60 p-2 font-mono text-[10px] text-foreground">
                    POST https://accounts.zoho.in/oauth/v2/token
                  </pre>
                  with parameters:
                  <div className="mt-1 pl-2 font-mono text-[10px] text-foreground">
                    • <code>code</code>: [generated_code]<br />
                    • <code>client_id</code>: [your_client_id]<br />
                    • <code>client_secret</code>: [your_client_secret]<br />
                    • <code>redirect_uri</code>: [your_redirect_uri]<br />
                    • <code>grant_type</code>: authorization_code
                  </div>
                  Copy the returned <code>refresh_token</code> value into the Refresh Token field above.
                </li>
              </ol>

              <div className="mt-3">
                <Button variant="outline" size="sm" onClick={openZohoConsole} className="gap-1.5 text-xs">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Zoho API Console
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button onClick={handleConnectAndTest} disabled={testing} className="gap-1.5">
            {testing && <Loader2 className="h-4 w-4 animate-spin" />}
            Connect & Test
          </Button>
          {isConnected && (
            <Button variant="outline" onClick={handleDisconnect} className="text-destructive hover:bg-destructive/5 hover:text-destructive">
              Disconnect
            </Button>
          )}
        </div>

        {testResult && (
          <div className={`rounded-xl border p-4 text-xs ${
            testResult.ok
              ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400'
              : 'border-destructive/20 bg-destructive/5 text-destructive'
          }`}>
            {testResult.ok && testResult.user ? (
              <div className="space-y-1">
                <div className="font-semibold text-foreground">Connection Successful!</div>
                <div>Connected as: <span className="font-medium text-foreground">{testResult.user.displayName}</span></div>
                <div>Primary email: <span className="font-medium text-foreground">{testResult.user.primaryEmail}</span></div>
                <div>Organisation ID: <span className="font-mono text-foreground">{testResult.user.zsoid}</span></div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="font-semibold">Connection Failed</div>
                <div>{testResult.error || 'An error occurred while connecting to Zoho.'}</div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

