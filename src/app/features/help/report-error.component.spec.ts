import {signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {SupportApi, SupportPrefill} from '../../core/services/support.api';
import {ReportErrorComponent} from './report-error.component';

describe('ReportErrorComponent', () => {
  const prefill: SupportPrefill = {category: 'RESULT_REPORT', subject: 'Erreur sur une correspondance de 644',
    context: {kind: 'PUBLISHED', resultId: 'talsam-644', observedValue: 644, system: 'maghrebin', text: 'قهار وهاب'}};
  const api = {create: vi.fn(() => of({}))};

  const render = async (authenticated = true) => {
    api.create.mockClear();
    TestBed.configureTestingModule({imports: [ReportErrorComponent], providers: [
      {provide: AuthService, useValue: {authenticated: signal(authenticated), userId: signal('alice'), available: signal(true), busy: signal(false), error: signal(''), login: vi.fn(), register: vi.fn()}},
      {provide: SupportApi, useValue: api}]});
    const fixture = TestBed.createComponent(ReportErrorComponent);
    fixture.componentRef.setInput('prefill', prefill);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return fixture;
  };

  it('shows the reported result and sends the report with its context', async () => {
    const fixture = await render(), component = fixture.componentInstance, el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.concerned')!.textContent).toContain('644');
    expect(el.querySelector('.concerned .text')!.textContent).toContain('قهار وهاب');
    expect(component.subject).toBe('Erreur sur une correspondance de 644');
    const done = vi.fn(); component.done.subscribe(done);
    component.reason = 'INCORRECT_VALUE'; component.message = 'La valeur attendue est 645.';
    await component.send(); fixture.detectChanges();
    expect(api.create).toHaveBeenCalledWith({category: 'RESULT_REPORT', reason: 'INCORRECT_VALUE', subject: 'Erreur sur une correspondance de 644',
      message: 'La valeur attendue est 645.', context: prefill.context});
    expect(el.querySelector('.sent')!.textContent).toContain('Merci, votre signalement a été envoyé.');
    (el.querySelector('.sent ion-button') as HTMLElement).click();
    expect(done).toHaveBeenCalled();
  });

  it('asks a guest to sign in before reporting', async () => {
    const fixture = await render(false), el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).toContain('Connectez-vous pour envoyer une demande');
    await fixture.componentInstance.send();
    expect(api.create).not.toHaveBeenCalled();
  });
});
