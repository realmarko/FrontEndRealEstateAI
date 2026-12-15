import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { TriStateToggleComponent } from './tri-state-toggle.component';

@Component({
  standalone: true,
  imports: [FormsModule, TriStateToggleComponent],
  template: `<app-tri-state-toggle label="Calle pavimentada" [(ngModel)]="value" />`
})
class HostComponent {
  value: boolean | null = null;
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

  it('starts with "No especificado" active when the model is null — never a silent "No"', () => {
    const active = buttons.find((b) => b.classList.contains('active'));
    expect(active?.textContent?.trim()).toBe('No especificado');
  });

  it('activates "Sí" and updates the model when clicked', () => {
    buttons[labels().indexOf('Sí')].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBeTrue();
  });

  it('activates "No" and updates the model when clicked', () => {
    buttons[labels().indexOf('No')].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBeFalse();
  });

  it('can go back to null ("No especificado") after being set — the whole point of this control', () => {
    buttons[labels().indexOf('No')].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value).toBeFalse();

    buttons[labels().indexOf('No especificado')].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value).toBeNull();
  });

  it('reflects an externally set false value without ever reading it as unknown', fakeAsync(() => {
    fixture.componentInstance.value = false;
    fixture.detectChanges();
    tick();

    const active = buttons.find((b) => b.classList.contains('active'));
    expect(active?.textContent?.trim()).toBe('No');
  }));
});
