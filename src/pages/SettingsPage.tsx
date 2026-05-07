import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useSettingsStore } from '../store/settingsStore'
import { normalizeApiKeyInput } from '../utils/apiKeys'

export default function SettingsPage() {
  const settings = useSettingsStore()
  const [showDg, setShowDg] = useState(false)
  const [showGemini, setShowGemini] = useState(false)
  const [saved, setSaved] = useState(false)
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('')
  const [localTerms, setLocalTerms] = useState(settings.domainTerms.join(', '))

  const handleSave = () => {
    settings.updateSettings({
      domainTerms: localTerms.split(',').map(t => t.trim()).filter(Boolean)
    })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6 overflow-auto h-full">
      <h1 className="text-xl font-semibold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">API Keys</CardTitle>
          <CardDescription>Keys are stored locally and never sent anywhere except the respective APIs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>Deepgram API Key</Label>
            <div className="flex gap-2">
              <Input type={showDg ? 'text' : 'password'} value={settings.deepgramApiKey}
                onChange={e => settings.updateSettings({
                  deepgramApiKey: normalizeApiKeyInput(e.target.value, ['VITE_DEEPGRAM_API_KEY', 'DEEPGRAM_API_KEY'])
                })}
                placeholder="dg_..." />
              <Button variant="outline" size="sm" onClick={() => setShowDg(!showDg)}>
                {showDg ? 'Hide' : 'Show'}
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Gemini API Key</Label>
            <div className="flex gap-2">
              <Input type={showGemini ? 'text' : 'password'} value={settings.geminiApiKey}
                onChange={e => settings.updateSettings({
                  geminiApiKey: normalizeApiKeyInput(e.target.value, ['VITE_GEMINI_API_KEY', 'GEMINI_API_KEY'])
                })}
                placeholder="AIza..." />
              <Button variant="outline" size="sm" onClick={() => setShowGemini(!showGemini)}>
                {showGemini ? 'Hide' : 'Show'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Default Attendees</CardTitle>
          <CardDescription>Pre-filled in every meeting setup for recurring participants.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input placeholder="Name" value={newName} onChange={e => setNewName(e.target.value)} />
            <Input placeholder="Role" value={newRole} onChange={e => setNewRole(e.target.value)} className="w-32" />
            <Button variant="outline" onClick={() => {
              if (newName.trim()) {
                settings.updateSettings({
                  defaultAttendees: [...settings.defaultAttendees, { name: newName.trim(), role: newRole.trim() }]
                })
                setNewName(''); setNewRole('')
              }
            }}>Add</Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {settings.defaultAttendees.map((a, i) => (
              <Badge key={i} variant="secondary" className="cursor-pointer"
                onClick={() => settings.updateSettings({
                  defaultAttendees: settings.defaultAttendees.filter((_, j) => j !== i)
                })}>
                {a.name} {a.role && `· ${a.role}`} ×
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Domain Terms</CardTitle>
          <CardDescription>Comma-separated. These are boosted in Deepgram and used as Gemini repair context.</CardDescription>
        </CardHeader>
        <CardContent>
          <Input value={localTerms} onChange={e => setLocalTerms(e.target.value)}
            placeholder="FSD, BRD, KYC, NSDL, Zoho" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Preferences</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label>Auto-start on meeting detection</Label>
              <p className="text-xs text-muted-foreground">Open setup dialog when Zoom/Teams is detected</p>
            </div>
            <Switch checked={settings.autoStart}
              onCheckedChange={v => settings.updateSettings({ autoStart: v })} />
          </div>
          <Separator />
          <div className="space-y-1.5">
            <Label>Confidence threshold: {settings.confidenceThreshold}</Label>
            <input type="range" min="0.5" max="1" step="0.05"
              value={settings.confidenceThreshold}
              onChange={e => settings.updateSettings({ confidenceThreshold: parseFloat(e.target.value) })}
              className="w-full" />
            <p className="text-xs text-muted-foreground">Words below this score are flagged with ⚠</p>
          </div>
          <Separator />
          <div className="space-y-1.5">
            <Label>Language</Label>
            <select value={settings.language}
              onChange={e => settings.updateSettings({ language: e.target.value })}
              className="w-full border rounded-md px-3 py-2 text-sm bg-background">
              <option value="en-IN">English (Indian)</option>
              <option value="multi">Hinglish / Auto-detect</option>
              <option value="en">English (US/UK)</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <Button onClick={handleSave} className="w-full">
        {saved ? 'Saved ✓' : 'Save Settings'}
      </Button>
    </div>
  )
}
