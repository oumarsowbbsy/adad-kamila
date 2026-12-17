import '@angular/compiler';
import '../../../test-setup';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {of, Subject} from 'rxjs';
import {AuthService} from './auth.service';
import {NotificationsStore, UserNotification} from './notifications.store';

describe('Notification unread counts', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000';
  let auth: {userId: ReturnType<typeof signal<string>>; authenticated: ReturnType<typeof signal<boolean>>; email: ReturnType<typeof signal<string>>; beforeLogout: ReturnType<typeof vi.fn>};
  let count: number, items: UserNotification[], marked: Set<string>, pending: Subject<{unreadCount: number}> | null;
  let store: NotificationsStore;
  let get: ReturnType<typeof vi.fn>, post: ReturnType<typeof vi.fn>;
  const settings = {preferences: {emailEnabled: true, pushEnabled: false, revision: 0}, emailAvailable: false, webAvailable: false, androidAvailable: false, iosAvailable: false, webPublicKey: ''};
  async function settle() { TestBed.tick(); for (let i = 0; i < 15; i++) await Promise.resolve(); TestBed.tick(); }
  beforeEach(async () => {
    sessionStorage.clear(); count = 31; marked = new Set(); pending = null;
    items = Array.from({length: 20}, (_, i) => ({id: i === 0 ? id : `test-${i}`, kind: 'SUPPORT', objectId: id, event: 'RECEIVED', status: 'OPEN', createdAt: '2026-11-07T12:00:00Z', readAt: null}));
    auth = {userId: signal('alice'), authenticated: signal(true), email: signal('alice@example.com'), beforeLogout: vi.fn()};
    get = vi.fn((url: string) => url.endsWith('/settings') ? of(settings) : url.endsWith('/summary') ? pending ?? of({unreadCount: count}) : url.endsWith('/' + id) ? of(items[0]) : of(items.map(item => ({...item}))));
    post = vi.fn((url: string) => {
      if (url.endsWith('/read-all')) { count = 0; items = items.map(item => ({...item, readAt: new Date().toISOString()})); return of({unreadCount: 0}); }
      if (!marked.has(url)) { marked.add(url); --count; } return of(null);
    });
    TestBed.configureTestingModule({providers: [{provide: AuthService, useValue: auth}, {provide: HttpClient, useValue: {get, post, delete: vi.fn(() => of(null))}}]});
    store = TestBed.inject(NotificationsStore); await settle();
  });
  afterEach(() => { TestBed.resetTestingModule(); sessionStorage.clear(); });
  it('uses the server total beyond the loaded page and does not decrement twice', async () => {
    expect(store.items()).toHaveLength(20); expect(store.unreadCount()).toBe(31);
    await store.markRead(id); expect(store.unreadCount()).toBe(30); expect(store.items()[0].readAt).toBeTruthy();
    await store.markRead(id); expect(store.unreadCount()).toBe(30);
  });
  it('clears the badge once the bell is opened while the list still shows what was new', async () => {
    await store.markSeen();
    expect(post).toHaveBeenCalledWith('/api/v1/notifications/read-all', {});
    expect(store.unreadCount()).toBe(0);
    expect(store.items().every(item => item.readAt === null)).toBe(true);
    await store.refreshUnread(); expect(store.unreadCount()).toBe(0);
    post.mockClear(); await store.markSeen(); expect(post).not.toHaveBeenCalled();
  });
  it('clears the badge at logout and ignores an old account response after switching accounts', async () => {
    pending = new Subject(); const previous = pending; const request = store.refreshUnread();
    pending = null; count = 2; auth.userId.set('bob'); auth.email.set('bob@example.com'); await settle();
    expect(store.unreadCount()).toBe(2);
    previous.next({unreadCount: 99}); previous.complete(); await request; expect(store.unreadCount()).toBe(2);
    auth.authenticated.set(false); auth.userId.set(''); await settle(); expect(store.unreadCount()).toBe(0); expect(store.items()).toHaveLength(0);
  });
  it('refreshes the server after marking all read so a newly arrived notification stays unread', async () => {
    post.mockImplementationOnce(() => {
      count = 1; items = [{...items[0], id: 'new-event', readAt: null}, ...items.map(item => ({...item, readAt: new Date().toISOString()}))];
      return of({unreadCount: 0});
    });
    await store.markAllRead(); expect(store.unreadCount()).toBe(1); expect(store.items()[0].id).toBe('new-event'); expect(store.items()[0].readAt).toBeNull();
  });
});
