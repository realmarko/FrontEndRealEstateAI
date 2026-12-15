import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { TriStateToggleComponent } from './tri-state-toggle.component';

// Reactive Forms, not ngModel — this is how every real usage in listing-form.component.html
// binds it ([formControlName]). Unlike template-driven ngModel, [formControl] calls writeValue
// synchronously on setValue, so these tests don't need fakeAsync/tick for that to settle.
@Component({
  standalone: true,
  imports: [ReactiveFormsModule, TriStateToggleComponent],
  template: `<app-tri-state-toggle label="Calle pavimentada" [formControl]="control" />`
})
class HostComponent {
  control = new FormControl<boolean | null>(null);
}

describe('TriStateToggleComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let buttons: HTMLButtonElement[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    buttons = fixture.debugElement.queryAll(By.css('button')).map((d) => d.nativeElement);
  });

  function labels(): string[] {
    return buttons.map((b) => b.textContent?.trim() ?? '');
  }

  it('starts with "No especificado" active when the control is null — never a silent "No"', () => {
    const active = buttons.find((b) => b.classList.contains('active'));
    expect(active?.textContent?.trim()).toBe('No especificado');
  });

  it('activates "Sí" and updates the control when clicked', () => {
    buttons[labels().indexOf('Sí')].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toBeTrue();
  });

  it('activates "No" and updates the control when clicked', () => {
    buttons[labels().indexOf('No')].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toBeFalse();
  });

  it('can go back to null ("No especificado") after being set — the whole point of this control', () => {
    buttons[labels().indexOf('No')].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeFalse();

    buttons[labels().indexOf('No especificado')].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeNull();
  });

  it('reflects an externally set false value without ever reading it as unknown', () => {
    fixture.componentInstance.control.setValue(false);
    fixture.detectChanges();

    const active = buttons.find((b) => b.classList.contains('active'));
    expect(active?.textContent?.trim()).toBe('No');
  });

  it('disables every option when the control is disabled', () => {
    fixture.componentInstance.control.disable();
    fixture.detectChanges();

    expect(buttons.every((b) => b.disabled)).toBeTrue();
  });
});
