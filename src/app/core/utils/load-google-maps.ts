import { environment } from '../../../environments/environment';

let loadPromise: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
  if (typeof google !== 'undefined' && google.maps) {
    return Promise.resolve();
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    // 'geometry' adds google.maps.geometry.poly.containsLocation, used to filter listings by
    // municipality polygon — and by the freehand-drawn search shape — client-side (see
    // map-view.component.ts): same in-memory filtering approach already used for every other
    // listing filter, so no new backend search endpoint. Also backs
    // google.maps.geometry.spherical.computeDistanceBetween, used to turn a viewport's rectangle
    // bounds into a circle for the POI-category backend proxy (map-view.component.ts's
    // searchPoiCategory). No 'drawing' library: its DrawingManager was removed from the Maps JS
    // API as of v3.65, so the freehand tool is hand-rolled from the map's own mouse events instead
    // (see map-view.component.ts). No 'places' library either — removed 2026-12-14: every
    // google.maps.places.PlacesService call in this app was a billed, client-side, per-visitor
    // Places request (see GeomarketingController.PlacesCount/PoiCategory's own comments); nothing
    // left here still calls the Places JS library directly.
    script.src = `https://maps.googleapis.com/maps/api/js?key=${environment.googleMapsApiKey}&libraries=geometry`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load the Google Maps script.'));
    document.head.appendChild(script);
  });

  return loadPromise;
}
