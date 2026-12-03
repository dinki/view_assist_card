import { html, type ReactiveController, type ReactiveControllerHost } from 'lit';

/**
 * Ticks a host on second or minute boundaries (re-aligned every tick so it never drifts) and
 * exposes `now`. Call `restart()` when the tick rate changes.
 */
export class ClockController implements ReactiveController {
  public now = new Date();

  private _timer?: number;

  constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _seconds: () => boolean,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    this.restart();
  }

  public hostDisconnected(): void {
    window.clearTimeout(this._timer);
    this._timer = undefined;
  }

  public restart(): void {
    window.clearTimeout(this._timer);
    this.now = new Date();
    this._host.requestUpdate();
    const interval = this._seconds() ? 1000 : 60_000;
    this._timer = window.setTimeout(() => this.restart(), interval - (Date.now() % interval));
  }
}

/** Render time parts, wrapping AM/PM (in whatever position the locale puts it) for styling. */
export function renderTimeParts(parts: Intl.DateTimeFormatPart[]) {
  return parts.map((part) =>
    part.type === 'dayPeriod' ? html`<span class="period">${part.value}</span>` : part.value,
  );
}
