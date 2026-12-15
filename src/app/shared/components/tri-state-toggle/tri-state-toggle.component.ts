import { Component, Input, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';

// A plain checkbox can only be checked or unchecked, so a `boolean | null` field (fact not yet
// captured vs. confirmed false) always collapses to false the moment it renders — indistinguishable
// from an explicit "no" to both the UI and whatever reads the saved value afterward. This renders
// the same null/true/false as three buttons instead, so "no sabemos" stays a real, savable state.
@Component({
  selector: 'app-tri-state-toggle',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './tri-state-toggle.component.html',
  styleUrl: './tri-state-toggle.component.css',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TriStateToggleComponent), multi: true }
  ]
})
export class TriStateToggleComponent implements ControlValueAccessor {
  @Input({ required: true }) label!: string;

  value: boolean | null = null;
  disabled = false;

  private onChange: (value: boolean | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: boolean | null): void {
    this.value = value ?? null;
  }

  registerOnChange(fn: (value: boolean | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  select(value: boolean | null): void {
    if (this.disabled) return;
    this.value = value;
    this.onChange(value);
    this.onTouched();
  }
}
