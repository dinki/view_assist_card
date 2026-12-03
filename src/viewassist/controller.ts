import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { subscribeViewAssist } from './store';
import type { VAStatus } from './types';

/** Lit controller exposing the live View Assist status and re-rendering the host on change. */
export class ViewAssistController implements ReactiveController {
  public status?: VAStatus;

  private _unsubscribe?: () => void;

  constructor(private readonly _host: ReactiveControllerHost) {
    _host.addController(this);
  }

  public hostConnected(): void {
    this._unsubscribe = subscribeViewAssist((status) => {
      this.status = status;
      this._host.requestUpdate();
    });
  }

  public hostDisconnected(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
  }
}
