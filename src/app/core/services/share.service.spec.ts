import {ShareService} from './share.service';

describe('ShareService', () => {
  const service = new ShareService();
  const nav = navigator as unknown as {share?: unknown; clipboard?: unknown};
  const original = {share: nav.share, clipboard: nav.clipboard};
  afterEach(() => {
    Object.defineProperty(navigator, 'share', {value: original.share, configurable: true});
    Object.defineProperty(navigator, 'clipboard', {value: original.clipboard, configurable: true});
  });

  it('uses the Web Share API when the browser provides it', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {value: share, configurable: true});
    await expect(service.share('644 = 4 × مانع', 'fiche')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({title: '644 = 4 × مانع', text: 'fiche'});
  });

  it('treats a closed share sheet as a cancellation, not an error', async () => {
    Object.defineProperty(navigator, 'share', {value: vi.fn().mockRejectedValue(Object.assign(new Error('x'), {name: 'AbortError'})), configurable: true});
    await expect(service.share('t', 'fiche')).resolves.toBe('cancelled');
  });

  it('copies the record when native sharing is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {value: undefined, configurable: true});
    Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
    await expect(service.share('t', 'fiche')).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('fiche');
  });
});
