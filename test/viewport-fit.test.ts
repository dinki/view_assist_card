import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/view-assist-card';
import type { ViewAssistCard } from '../src/view-assist-card';
import { resetViewportFit, VIEWPORT_HEIGHT_VAR } from '../src/utils/viewport-fit';
import { mockHass } from './helpers';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function createCard(layout: string | undefined, top: number) {
  const card = document.createElement('view-assist-card') as ViewAssistCard;
  card.setConfig({ type: 'custom:view-assist-card' });
  card.hass = mockHass();
  card.layout = layout;
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
  document.body.appendChild(card);
  await card.updateComplete;
  await nextFrame();
  return card;
}

async function createUnframed(top: number | 'hidden') {
  const card = document.createElement('view-assist-card') as ViewAssistCard;
  card.setConfig({ type: 'custom:view-assist-card' });
  card.hass = mockHass();
  card.layout = 'panel';
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
    (top === 'hidden' ? { top: 0, width: 0, height: 0 } : { top }) as DOMRect,
  );
  document.body.appendChild(card);
  await card.updateComplete;
  return card;
}

const fitted = (card: HTMLElement) => card.style.getPropertyValue(VIEWPORT_HEIGHT_VAR);

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  resetViewportFit();
});

describe('panel view height', () => {
  it('fills the screen below the card top in a panel view', async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const card = await createCard('panel', 56);
    expect(card.hasAttribute('ispanel')).toBe(true);
    expect(fitted(card)).toBe('744px');
  });

  it('follows screen resizes', async () => {
    const height = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    const card = await createCard('panel', 0);
    height.mockReturnValue(600);
    window.dispatchEvent(new Event('resize'));
    await nextFrame();
    expect(fitted(card)).toBe('600px');
  });

  it('leaves other views to size the card', async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    expect(fitted(await createCard(undefined, 0))).toBe('');
  });

  it('ignores an unusable measurement', async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    expect(fitted(await createCard('panel', 790))).toBe('');
  });

  it('sizes the card before the first paint, without waiting a frame', async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    expect(fitted(await createUnframed(100))).toBe('700px');
  });

  it('starts a card that is not laid out yet at the last measured height', async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    await createUnframed(56);
    document.body.innerHTML = '';
    expect(fitted(await createUnframed('hidden'))).toBe('744px');
  });
});
