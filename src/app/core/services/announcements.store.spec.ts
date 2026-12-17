import {announcementSegments, announcementTarget, localized, parseDismissed, Announcement} from './announcements.store';

const announcement: Announcement = {
  id: '11111111-1111-1111-1111-111111111111', level: 'INFO', link: null, startsAt: '2026-11-14T00:00:00Z',
  fr: {title: 'Maintenance', body: 'Ce soir'}, en: {title: 'Maintenance', body: 'Tonight'}, ar: {title: '', body: ''}
};

describe('announcements', () => {
  it('uses the app language and falls back to French when a translation is missing', () => {
    expect(localized(announcement, 'en').body).toBe('Tonight');
    expect(localized(announcement, 'ar').body).toBe('Ce soir');
  });
  it('shows each translated field, even when only the title or only the text is translated', () => {
    const arabic = {...announcement, ar: {title: 'صيانة', body: 'الليلة'}};
    expect(localized(arabic, 'ar')).toEqual({title: 'صيانة', body: 'الليلة'});
    expect(localized({...announcement, en: {title: 'Update', body: ''}}, 'en')).toEqual({title: 'Update', body: 'Ce soir'});
    expect(localized(arabic, 'fr')).toEqual({title: 'Maintenance', body: 'Ce soir'});
  });
  it('understands app screens and https pages only', () => {
    expect(announcementTarget('/tab/trouver')).toEqual({kind: 'tab', tab: 'trouver'});
    expect(announcementTarget('/settings')).toEqual({kind: 'settings'});
    expect(announcementTarget('https://example.org/x')).toEqual({kind: 'web', url: 'https://example.org/x'});
    expect(announcementTarget('javascript:alert(1)')).toBeNull();
    expect(announcementTarget('http://example.org')).toBeNull();
    expect(announcementTarget(null)).toBeNull();
  });
  it('makes web addresses written in the text clickable, https only, without the final punctuation', () => {
    expect(announcementSegments('Inscrivez-vous sur https://example.org/live. Merci')).toEqual([
      {text: 'Inscrivez-vous sur '}, {text: 'https://example.org/live', url: 'https://example.org/live'}, {text: '. Merci'}]);
    expect(announcementSegments('Voir www.example.org, puis http://example.org')).toEqual([
      {text: 'Voir '}, {text: 'www.example.org', url: 'https://www.example.org'}, {text: ', puis http://example.org'}]);
    expect(announcementSegments('Sans lien')).toEqual([{text: 'Sans lien'}]);
  });
  it('reads the dismissed list defensively', () => {
    expect(parseDismissed('not json')).toEqual([]);
    expect(parseDismissed(JSON.stringify([announcement.id, 'x', 3]))).toEqual([announcement.id]);
  });
});
