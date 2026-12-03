import type { ReactiveController, ReactiveControllerHost } from 'lit';

/** Custom property the measured height is written to on the host. */
export const VIEWPORT_HEIGHT_VAR = '--va-card-viewport-height';

/** Below this the measurement is treated as unusable (px). */
const MIN_HEIGHT = 120;

/** Last successful measurement on this page, shared by all cards. */
let lastHeight: string | undefined;

/**
 * Sizes a card to the space between its top edge and the bottom of the screen.
 *
 * HA's panel view only gives its card a `min-height` (100vh), so `height: 100%` never resolves
 * and the card grows with its content. `--header-height` is a constant 56px even when the
 * dashboard header is hidden (as on View Assist devices), so it can't be used in CSS either.
 * Measuring the card's position covers both cases.
 */
export class ViewportFitController implements ReactiveController {
  private _frame?: number;

  /** Set on connect: the next update measures synchronously, before the browser paints. */
  private _pendingFirst = false;

  private _onResize = () => this.schedule();

  constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _enabled: () => boolean,
  ) {
    _host.addController(this);
  }

  hostConnected(): void {
    window.addEventListener('resize', this._onResize);
    window.visualViewport?.addEventListener('resize', this._onResize);
    this._pendingFirst = true;
  }

  hostDisconnected(): void {
    window.removeEventListener('resize', this._onResize);
    window.visualViewport?.removeEventListener('resize', this._onResize);
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
  }

  /**
   * The first update after connecting measures straight away (Lit's update runs before paint), so
   * the card is shown at its final height instead of being resized a frame later. While it isn't
   * laid out yet, the last height measured on this page is used (normally the same, since every
   * View Assist view has the same screen and header). Later updates re-check on the next frame.
   */
  hostUpdated(): void {
    if (this._pendingFirst) {
      this._pendingFirst = false;
      if (
        this._enabled() &&
        lastHeight &&
        !this._host.style.getPropertyValue(VIEWPORT_HEIGHT_VAR)
      ) {
        this._host.style.setProperty(VIEWPORT_HEIGHT_VAR, lastHeight);
      }
      this.measure();
    }
    this.schedule();
  }

  /** Measure on the next frame, after HA has finished laying out the view. */
  schedule(): void {
    if (this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      this.measure();
    });
  }

  measure(): void {
    const style = this._host.style;
    if (!this._enabled()) {
      style.removeProperty(VIEWPORT_HEIGHT_VAR);
      return;
    }
    const rect = this._host.getBoundingClientRect();
    // Not laid out (hidden view, detached): keep what we have.
    if (rect.width === 0 && rect.height === 0 && rect.top === 0) return;
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    // Document position, so a scrolled page doesn't shrink the card.
    const top = rect.top + window.scrollY;
    const available = Math.floor(viewport - top);
    // Not laid out yet, or scrolled far down: keep the content height rather than collapsing.
    if (available < MIN_HEIGHT) {
      style.removeProperty(VIEWPORT_HEIGHT_VAR);
      return;
    }
    const height = `${available}px`;
    lastHeight = height;
    if (style.getPropertyValue(VIEWPORT_HEIGHT_VAR) !== height) {
      style.setProperty(VIEWPORT_HEIGHT_VAR, height);
    }
  }
}

/** For tests. */
export function resetViewportFit(): void {
  lastHeight = undefined;
}
