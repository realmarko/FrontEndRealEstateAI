import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild, signal } from '@angular/core';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { PipelineStage, SaleProcessCreateInput } from '../../../core/models/pipeline.model';

// Mirrors ContactModalComponent's shape (signal-backed fields, closed/sent outputs, caller owns
// visibility via @if) rather than a ReactiveForms group — this form is short enough that the
// extra machinery wouldn't pay for itself.
@Component({
  selector: 'app-new-deal-modal',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './new-deal-modal.component.html',
  styleUrl: './new-deal-modal.component.css'
})
export class NewDealModalComponent implements OnInit, AfterViewInit {
  @ViewChild('modalEl') private readonly modalEl?: ElementRef<HTMLElement>;

  @Input({ required: true }) stages: PipelineStage[] = [];
  @Input() saving = false;
  // Set when opened from a listing's own "Add to pipeline" button (listing-detail) so the
  // property side of the form arrives pre-filled and the created deal links back to it —
  // left unset for the pipeline board's own "New property" button, which has no listing yet.
  @Input() initialAddress = '';
  @Input() initialPrice: number | null = null;
  @Input() listingId?: string;

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<SaleProcessCreateInput>();

  readonly clientName = signal('');
  readonly clientPhone = signal('');
  readonly propertyAddress = signal('');
  readonly estimatedPrice = signal<number | null>(null);
  readonly stageId = signal<number | null>(null);

  // Reads the @Input prefill values here rather than in the field initializers above — Angular
  // sets @Input properties after construction, so initialAddress/initialPrice are still at their
  // default (empty/null) during the signals' own initializers.
  ngOnInit(): void {
    this.propertyAddress.set(this.initialAddress);
    this.estimatedPrice.set(this.initialPrice);
  }

  close(): void {
    if (this.saving) return;
    this.closed.emit();
  }

  submit(): void {
    const clientName = this.clientName().trim();
    const clientPhone = this.clientPhone().trim();
    const propertyAddress = this.propertyAddress().trim();
    const estimatedPrice = this.estimatedPrice();
    if (!clientName || !clientPhone || !propertyAddress || estimatedPrice === null || estimatedPrice <= 0) return;

    this.saved.emit({
      clientName,
      clientPhone,
      propertyAddress,
      estimatedPrice,
      // Falls back to the first stage, matching what the <select> shows pre-selected when the
      // user never touches the dropdown (its [value] binding defaults the same way) — otherwise
      // the submitted stage could silently diverge from what was visually selected.
      stageId: this.stageId() ?? this.stages[0]?.id,
      listingId: this.listingId
    });
  }

  // Moves focus into the dialog on open — without this, a screen reader never announces that a
  // modal appeared, and a keyboard user's focus stays wherever it was on the page behind it.
  ngAfterViewInit(): void {
    this.modalEl?.nativeElement.focus();
  }
}
