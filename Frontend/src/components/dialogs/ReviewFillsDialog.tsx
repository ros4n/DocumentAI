import { useMemo } from 'react'
import { Button } from '../ui/button'
import Sheet from '../ui/sheet'
import { Switch } from '../ui/switch'
import { suggestOptions } from '../../lib/formFill'
import type { FillDecision, FormAnalysis, FormField } from '../../lib/formFill'
import { loadProfile } from '../../lib/profile'

type Edit = FillDecision & { include: boolean }

interface ReviewFillsDialogProps {
  analysis: FormAnalysis
  edits: Edit[]
  busy: boolean
  onUpdateEdit: (fieldId: string, patch: Partial<Edit>) => void
  onSelectGroupOption: (group: string, fieldId: string | null) => void
  onToggleGroup: (group: string, include: boolean) => void
  onCancel: () => void
  onApply: () => void
}

function Choice({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`h-11 rounded-full border px-4 text-sm font-medium transition-colors ${
        on ? 'border-accent bg-accent-soft text-accent-hover' : 'border-border-strong text-text-muted'
      }`}
    >
      {label}
    </button>
  )
}

export default function ReviewFillsDialog({
  analysis,
  edits,
  busy,
  onUpdateEdit,
  onSelectGroupOption,
  onToggleGroup,
  onCancel,
  onApply,
}: ReviewFillsDialogProps) {
  const fieldById = useMemo(
    () => new Map(analysis.fields.map((f) => [f.id, f] as const)),
    [analysis.fields]
  )
  const suggestions = useMemo(() => {
    const profile = loadProfile()
    return new Map(
      analysis.fields
        .filter((f) => f.kind === 'text')
        .map((f) => [f.id, suggestOptions(f, profile, f.options)] as const)
    )
  }, [analysis.fields])

  const isEmpty = (d: Edit) => {
    const kind = fieldById.get(d.fieldId)?.kind
    return d.include && !d.value.trim() && (kind === 'text' || kind === 'date')
  }
  const empty = edits.filter(isEmpty).length
  const willWrite = edits.some((d) => d.include && (d.checked || d.value.trim()))

  const control = (d: Edit, field: FormField, name: string) => {
    if (field.kind === 'signature') {
      return <p className="text-sm text-text-muted">Left blank for you to sign by hand.</p>
    }
    if (field.kind === 'checkbox') {
      return (
        <label className="flex h-11 items-center gap-3 text-[15px]">
          <input
            type="checkbox"
            className="size-5 accent-[var(--accent)]"
            checked={d.include && d.checked}
            disabled={!d.include}
            onChange={(e) => onUpdateEdit(d.fieldId, { checked: e.target.checked })}
          />
          Tick this box
        </label>
      )
    }
    const options = suggestions.get(d.fieldId) ?? []
    // A blank or ISO value uses the native date picker; a value already
    // formatted for the form (e.g. "12/04/1991") stays editable text.
    const picker = field.kind === 'date' && (!d.value || /^\d{4}-\d{2}-\d{2}$/.test(d.value))
    return (
      <>
        <input
          className="field"
          type={picker ? 'date' : 'text'}
          aria-label={name}
          value={d.value}
          disabled={!d.include}
          placeholder="Leave blank"
          list={options.length > 0 ? `options-${d.fieldId}` : undefined}
          onChange={(e) => onUpdateEdit(d.fieldId, { value: e.target.value })}
        />
        {options.length > 0 && (
          <datalist id={`options-${d.fieldId}`}>
            {options.map((o) => <option key={o} value={o} />)}
          </datalist>
        )}
      </>
    )
  }

  return (
    <Sheet
      full
      title="Check the values"
      detail={
        empty > 0
          ? `${empty} ${empty === 1 ? 'field has' : 'fields have'} no match in your details`
          : 'Everything found a match in your details'
      }
      onClose={onCancel}
      actions={
        <Button className="flex-1" onClick={onApply} loading={busy} disabled={!willWrite}>
          Fill the form
        </Button>
      }
    >
      <ul className="divide-y divide-border">
        {edits.map((d) => {
          const field = fieldById.get(d.fieldId)
          if (!field) return null

          if (field.kind === 'checkbox' && field.group) {
            const group = field.group
            const members = edits.filter((x) => {
              const f = fieldById.get(x.fieldId)
              return f?.kind === 'checkbox' && f.group === group
            })
            if (members[0]?.fieldId !== d.fieldId) return null
            const included = members.some((x) => x.include)
            const anyChecked = members.some((x) => x.include && x.checked)
            return (
              <li key={group} className="py-4">
                <div className="mb-2 flex items-center justify-between gap-4">
                  <p className="text-[15px] font-medium">{group}</p>
                  <Switch
                    checked={included}
                    onCheckedChange={(c) => onToggleGroup(group, c)}
                    aria-label={`Fill ${group}`}
                  />
                </div>
                {included && (
                  <div role="radiogroup" aria-label={group} className="flex flex-wrap gap-2">
                    {members.map((m) => (
                      <Choice
                        key={m.fieldId}
                        on={m.include && m.checked}
                        label={fieldById.get(m.fieldId)?.label || 'Option'}
                        onClick={() => onSelectGroupOption(group, m.fieldId)}
                      />
                    ))}
                    <Choice on={!anyChecked} label="None" onClick={() => onSelectGroupOption(group, null)} />
                  </div>
                )}
              </li>
            )
          }

          const name = field.label || 'Unnamed field'
          return (
            <li key={d.fieldId} className="py-4">
              <div className="mb-2 flex items-center justify-between gap-4">
                <p className={`min-w-0 text-[15px] font-medium ${d.include ? '' : 'text-text-faint'}`}>{name}</p>
                {field.kind !== 'signature' && (
                  <Switch
                    checked={d.include}
                    onCheckedChange={(c) => onUpdateEdit(d.fieldId, { include: c })}
                    aria-label={`Fill ${name}`}
                  />
                )}
              </div>
              {d.include && control(d, field, name)}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
