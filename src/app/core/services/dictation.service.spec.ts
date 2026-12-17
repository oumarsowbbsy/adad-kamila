import {TestBed} from '@angular/core/testing';
import {DictationFailure, DictationService, dictatedNumber, dictationLocale} from './dictation.service';

describe('dictatedNumber', () => {
  it('reads the number spoken in any script, ignoring thousands separators', () => {
    expect(dictatedNumber('644')).toBe(644);
    expect(dictatedNumber('٦٤٤')).toBe(644);
    expect(dictatedNumber('۷۸۶')).toBe(786);
    expect(dictatedNumber('1 200')).toBe(1200);
    expect(dictatedNumber('six cent quarante-quatre')).toBeNull();
    expect(dictatedNumber('0')).toBeNull();
  });
  it('dictates in the language of the application', () => {
    expect(dictationLocale('ar')).toBe('ar-SA');
    expect(dictationLocale('en')).toBe('en-US');
    expect(dictationLocale('fr')).toBe('fr-FR');
  });
});

describe('DictationService in the browser', () => {
  class FakeRecognition {
    static last: FakeRecognition;
    lang = ''; continuous = true; interimResults = false; maxAlternatives = 0;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: {error: string}) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() { FakeRecognition.last = this; }
    start() {} abort() {}
    stop() { this.onend?.(); }
    say(text: string) { this.onresult?.({results: [Object.assign([{transcript: text}], {isFinal: true})]}); }
  }
  beforeEach(() => { (window as unknown as {webkitSpeechRecognition: unknown}).webkitSpeechRecognition = FakeRecognition; });
  afterEach(() => { delete (window as unknown as {webkitSpeechRecognition?: unknown}).webkitSpeechRecognition; });

  it('returns what was heard in the requested language', async () => {
    const service = TestBed.inject(DictationService);
    expect(await service.available()).toBe(true);
    const partials: string[] = [];
    const heard = service.listen('ar-SA', text => partials.push(text));
    expect(FakeRecognition.last.lang).toBe('ar-SA');
    FakeRecognition.last.say('بسم الله');
    FakeRecognition.last.onend!();
    await expect(heard).resolves.toBe('بسم الله');
    expect(partials).toEqual(['بسم الله']);
  });

  it('explains a refused microphone and keeps what was heard when stopped by hand', async () => {
    const service = TestBed.inject(DictationService);
    const refused = service.listen('fr-FR');
    FakeRecognition.last.onerror!({error: 'not-allowed'}); FakeRecognition.last.onend!();
    await expect(refused).rejects.toEqual(new DictationFailure('Micro refusé. Autorisez le micro dans les réglages pour dicter.'));
    const stopped = service.listen('fr-FR');
    FakeRecognition.last.say('644');
    service.stop();
    await expect(stopped).resolves.toBe('644');
  });
});
