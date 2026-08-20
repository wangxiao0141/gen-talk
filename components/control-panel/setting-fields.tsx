'use client';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { EFFORTS, effortWarning, modelHint } from '@/lib/settings';
import type { Effort, ModelId } from '@/src/types';

export function SliderRow({
  label,
  value,
  display,
  min,
  max,
  step = 1,
  hint,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs">{label}</Label>
        <span className="text-muted-foreground font-mono text-xs">{display}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([next]) => onChange(next ?? min)}
      />
      {hint ? <p className="text-muted-foreground/60 text-[11px] leading-snug">{hint}</p> : null}
    </div>
  );
}

export function ModelSelect({
  label,
  value,
  models,
  disabled,
  onChange,
}: {
  label: string;
  value: ModelId;
  models: readonly ModelId[];
  disabled?: boolean;
  onChange: (value: ModelId) => void;
}) {
  const hint = modelHint(value);
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select value={value} disabled={disabled} onValueChange={(next) => onChange(next as ModelId)}>
        <SelectTrigger size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {models.map((model) => {
            const speed = modelHint(model);
            return (
              <SelectItem key={model} value={model} className="font-mono text-xs">
                {model}
                {speed ? (
                  <span className="text-muted-foreground/60 ml-2 font-sans text-[10px]">
                    {speed}
                  </span>
                ) : null}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {hint ? (
        <p className="text-muted-foreground/60 text-[11px] leading-snug">实测单次 {hint}</p>
      ) : null}
    </div>
  );
}

export function EffortSelect({
  label,
  value,
  model,
  disabled,
  onChange,
}: {
  label: string;
  value: Effort;
  model: ModelId;
  disabled?: boolean;
  onChange: (value: Effort) => void;
}) {
  const warning = effortWarning(model, value);
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select value={value} disabled={disabled} onValueChange={(next) => onChange(next as Effort)}>
        <SelectTrigger size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {EFFORTS.map((effort) => (
            <SelectItem key={effort.value} value={effort.value}>
              {effort.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {warning ? (
        <p className="text-[11px] leading-snug text-amber-600 dark:text-amber-500">{warning}</p>
      ) : null}
    </div>
  );
}
