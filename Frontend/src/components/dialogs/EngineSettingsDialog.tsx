import { useState } from 'react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { Button } from '../ui/button'
import Segmented from '../ui/Segmented'
import Sheet from '../ui/sheet'
import { Switch } from '../ui/switch'
import { getThemePreference, setThemePreference } from '../../lib/theme'
import type { ThemePreference } from '../../lib/theme'
import type { useEngineSettings } from '../../hooks/useEngineSettings'

function TextField({
  label,
  ...props
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input className="field" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} {...props} />
    </label>
  )
}

function Section({ title, about, children }: { title: string; about: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-border py-6">
      <div>
        <h3 className="text-[17px] font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-text-muted">{about}</p>
      </div>
      {children}
    </section>
  )
}

function TestRow({
  onTest, testing, disabled, ok, message,
}: { onTest: () => void; testing: boolean; disabled: boolean; ok: boolean; message: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" onClick={onTest} loading={testing} disabled={disabled}>
        Test connection
      </Button>
      <span role="status" className={`min-w-0 break-words text-sm ${ok ? 'text-success' : 'text-danger'}`}>
        {message}
      </span>
    </div>
  )
}

export default function EngineSettingsDialog({ settings: s }: { settings: ReturnType<typeof useEngineSettings> }) {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference)
  const { llm, setLlm } = s

  return (
    <Sheet
      full
      title="Settings"
      onClose={s.close}
      actions={<Button className="flex-1" onClick={s.saveSettings}>Save</Button>}
    >
      <section className="pb-6 pt-1">
        <h3 className="mb-3 text-[17px] font-semibold">Theme</h3>
        <Segmented
          label="Theme"
          value={theme}
          options={[
            { value: 'system', label: 'Phone' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          onChange={(v) => {
            setTheme(v)
            setThemePreference(v)
          }}
        />
      </section>

      <Section
        title="Backup text reader"
        about="Scans are read on the Snappy server. If it can't be reached, Snappy tries your own Unlimited-OCR server, then reads on the phone. Leave this empty if you don't run one."
      >
        <TextField
          label="Server address"
          inputMode="url"
          placeholder="http://192.168.1.50:8000"
          value={s.serverUrlInput}
          onChange={(e) => s.setServerUrlInput(e.target.value)}
        />
        <TextField
          label="API key (optional)"
          type="password"
          value={s.serverKeyInput}
          onChange={(e) => s.setServerKeyInput(e.target.value)}
        />
        <TestRow
          onTest={s.testOcr}
          testing={s.ocrTesting}
          disabled={!s.serverUrlInput.trim()}
          ok={s.ocrTestOk}
          message={s.ocrTestMsg}
        />
      </Section>

      <Section
        title="AI matching"
        about="Matches unusual field names to your details using any OpenAI-compatible service. Your form and details are sent to the address below. Without it, Snappy matches by keyword."
      >
        <TextField
          label="Service address"
          inputMode="url"
          placeholder="https://api.example.com/v1"
          value={llm.url}
          onChange={(e) => setLlm({ ...llm, url: e.target.value })}
        />
        <TextField
          label="API key (kept on this phone)"
          type="password"
          value={llm.apiKey}
          onChange={(e) => setLlm({ ...llm, apiKey: e.target.value })}
        />
        <TextField
          label="Model"
          list="llm-models"
          value={llm.model}
          onChange={(e) => setLlm({ ...llm, model: e.target.value })}
        />
        <datalist id="llm-models">
          {s.modelOptions.map((id) => <option key={id} value={id} />)}
        </datalist>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={s.loadModels} loading={s.modelsLoading} disabled={!llm.url.trim()}>
            Find models
          </Button>
          <span role="status" className={`min-w-0 break-words text-sm ${s.modelsError ? 'text-danger' : 'text-text-muted'}`}>
            {s.modelsError || (s.modelOptions.length > 0 ? `${s.modelOptions.length} found. Tap the Model field to pick one.` : '')}
          </span>
        </div>
        <label className="flex min-h-12 items-center justify-between gap-4">
          <span>
            <span className="block text-[15px] font-medium">Model can see images</span>
            <span className="block text-sm text-text-muted">Lets it read the form's layout directly</span>
          </span>
          <Switch checked={llm.vision} onCheckedChange={(c) => setLlm({ ...llm, vision: c })} />
        </label>
        <TestRow
          onTest={s.testLlm}
          testing={s.llmTesting}
          disabled={!llm.url.trim()}
          ok={s.llmTestOk}
          message={s.llmTestMsg}
        />
      </Section>
    </Sheet>
  )
}
