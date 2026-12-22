import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AgentsListComponent } from './agents-list.component';

describe('AgentsListComponent', () => {
  it('requests the directory only once on first visit', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    TestBed.createComponent(AgentsListComponent);

    const requests = TestBed.inject(HttpTestingController).match((r) => r.url.endsWith('/agents'));
    expect(requests.length).toBe(1);
  });
});
