import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideToastr } from 'ngx-toastr';
import { listingDtoFixture } from '../../core/testing/listing-dto.fixture';
import { MapViewComponent } from './map-view.component';

// The real Google map is never created here (each one is billed): bounds and markers are fakes.
const bounds = (swLat: number, swLng: number, neLat: number, neLng: number) => ({
  getSouthWest: () => ({ lat: () => swLat, lng: () => swLng }),
  getNorthEast: () => ({ lat: () => neLat, lng: () => neLng }),
  contains: () => true
});

class FakeMarker {
  static created = 0;
  constructor() { FakeMarker.created++; }
  addListener() {}
  setMap() {}
  setOpacity() {}
  getPosition() { return null; }
}

describe('MapViewComponent area listings', () => {
  let fixture: ComponentFixture<MapViewComponent>;
  let component: any;
  let http: HttpTestingController;
  let originalGoogle: unknown;

  beforeEach(() => {
    localStorage.clear();
    originalGoogle = (window as any).google;
    (window as any).google = { maps: { Marker: FakeMarker, Size: class {}, Point: class {} } };
    FakeMarker.created = 0;
    spyOn(MapViewComponent.prototype as any, 'waitForGoogleMaps');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideToastr()]
    });
    TestBed.overrideComponent(MapViewComponent, { set: { template: '', imports: [] } });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => ((window as any).google = originalGoogle));

  const create = () => {
    fixture = TestBed.createComponent(MapViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const settle = () => {
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();
  };
  const searches = () => http.match((r) => r.url.endsWith('/listings'));
  const answer = (ids: string[], totalCount = ids.length) => {
    const [request] = searches();
    request.flush({
      items: ids.map((id) => listingDtoFixture({ id, latitude: 19, longitude: -98, viableForBusinessTypes: [] })),
      totalCount
    });
    fixture.detectChanges();
    return request.request.params;
  };
  const moveTo = (box: ReturnType<typeof bounds>) => {
    component.mapBounds.set(box);
    settle();
  };

  it('waits for the map, then asks for the viewport with the active filters', fakeAsync(() => {
    create();
    settle();
    expect(searches().length).toBe(0);

    component.typeFilter.set('rent');
    moveTo(bounds(18, -99, 20, -97));

    const params = answer(['a']);
    expect(params.get('swLat')).toBe('18');
    expect(params.get('neLng')).toBe('-97');
    expect(params.get('listingType')).toBe('1');
    expect(params.get('pageSize')).toBe('100');
  }));

  it('does not ask again when zooming into an area it already has in full', fakeAsync(() => {
    create();
    moveTo(bounds(18, -99, 20, -97));
    answer(['a']);

    moveTo(bounds(18.5, -98.5, 19.5, -97.5));

    expect(searches().length).toBe(0);
  }));

  it('asks again when zooming into an area that was truncated, and reports the truncation', fakeAsync(() => {
    create();
    moveTo(bounds(18, -99, 20, -97));
    answer(['a'], 250);
    expect(component.truncated()).toBeTrue();
    expect(component.totalInArea()).toBe(250);

    moveTo(bounds(18.5, -98.5, 19.5, -97.5));

    expect(searches().length).toBe(1);
  }));

  it('narrows a selected municipality to the viewport, so zooming in reaches more of it', fakeAsync(() => {
    (window as any).google.maps.LatLngBounds = class {
      extend() {}
      getSouthWest() { return { lat: () => 18, lng: () => -99 }; }
      getNorthEast() { return { lat: () => 20, lng: () => -97 }; }
    };
    (window as any).google.maps.geometry = { poly: { containsLocation: () => true } };
    (window as any).google.maps.LatLng = class {};
    create();
    component.municipalityPolygon.set({ getPaths: () => [] });
    moveTo(bounds(19, -100, 21, -98));

    const params = answer(['a'], 250);

    expect([params.get('swLat'), params.get('swLng'), params.get('neLat'), params.get('neLng')]).toEqual(['19', '-99', '20', '-98']);
  }));

  it('only replaces the markers whose listing changed', fakeAsync(() => {
    create();
    component.listingClusterer = { addMarkers() {}, removeMarkers() {}, render() {} };
    component.map = {};
    moveTo(bounds(18, -99, 20, -97));
    answer(['a', 'b']);
    expect(FakeMarker.created).toBe(2);

    moveTo(bounds(17, -100, 21, -96));
    answer(['a', 'b', 'c']);

    expect(FakeMarker.created).toBe(3);
  }));
});
