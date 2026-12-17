import {beforeEach, describe, expect, it, vi} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ScreenProtectionService} from './screen-protection.service';

describe('ScreenProtectionService', () => {
  beforeEach(() => TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]}));

  it('relaie les événements natifs de capture et d’enregistrement', () => {
    const service = TestBed.inject(ScreenProtectionService);
    expect(service.notice()).toBeNull();
    window.dispatchEvent(new Event('adadScreenshot'));
    expect(service.notice()).toBe('SCREENSHOT');
    window.dispatchEvent(new Event('adadScreenRecording'));
    expect(service.notice()).toBe('RECORDING');
    service.dismiss();
    expect(service.notice()).toBeNull();
  });

  it('ne lit pas le réglage hors de l’application Android', () => {
    TestBed.inject(ScreenProtectionService);
    TestBed.inject(HttpTestingController).expectNone('/api/v1/app-config');
  });

  it('applique le choix de l’administrateur', async () => {
    const service = TestBed.inject(ScreenProtectionService);
    const native = vi.fn().mockResolvedValue({enabled: false});
    service.native = {setEnabled: native};
    const done = service.refresh();
    TestBed.inject(HttpTestingController).expectOne('/api/v1/app-config').flush({screenProtection: false});
    await done;
    expect(native).toHaveBeenCalledWith({enabled: false});
  });

  it('garde le dernier choix connu si le serveur ne répond pas', async () => {
    const service = TestBed.inject(ScreenProtectionService);
    const native = vi.fn();
    service.native = {setEnabled: native};
    const done = service.refresh();
    TestBed.inject(HttpTestingController).expectOne('/api/v1/app-config').flush('indisponible', {status: 503, statusText: 'Service Unavailable'});
    await done;
    expect(native).not.toHaveBeenCalled();
  });
});
