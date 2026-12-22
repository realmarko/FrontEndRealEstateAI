import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideToastr } from 'ngx-toastr';
import { fromDto } from '../../../core/services/listing-api.adapter';
import { listingDtoFixture } from '../../../core/testing/listing-dto.fixture';
import { ListingGridComponent } from './listing-grid.component';

describe('ListingGridComponent', () => {
  it('lazy-loads card photos beyond the first three', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideToastr()]
    });
    const fixture = TestBed.createComponent(ListingGridComponent);
    fixture.componentRef.setInput(
      'listings',
      [1, 2, 3, 4, 5].map((n) => fromDto(listingDtoFixture({ id: `l${n}`, viableForBusinessTypes: [] })))
    );
    fixture.detectChanges();

    const photos: NodeListOf<HTMLImageElement> = fixture.nativeElement.querySelectorAll('img.photo');
    expect(Array.from(photos, (img) => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'eager', 'lazy', 'lazy']);
  });
});
