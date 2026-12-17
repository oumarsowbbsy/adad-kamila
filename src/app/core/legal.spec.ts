import {legalUrl} from './legal';

describe('legalUrl', () => {
  it('uses the bundled path on the web, served under /mobile/', () => {
    expect(legalUrl('cgu', false, '')).toBe('assets/legal/cgu.html');
  });

  it('points the installed app to the published copy, since the system browser cannot open bundled files', () => {
    expect(legalUrl('cgv', true, 'https://adadkamila.com')).toBe('https://adadkamila.com/mobile/assets/legal/cgv.html');
  });
});
