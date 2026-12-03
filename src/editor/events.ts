import type { HeaderConfig, HeaderStatusIconConfig } from '../header/types';
import type { WidgetConfig } from '../widgets/types';

/** Events passed between the editor's sub-elements. */
declare global {
  interface HASSDomEvents {
    'widgets-changed': { widgets: WidgetConfig[] };
    'edit-widget': { index: number };
    'widget-config-changed': { config: WidgetConfig };
    'go-back': undefined;
    'header-changed': { header: HeaderConfig | undefined };
    'edit-status-icon': { index: number };
    'status-icon-changed': { config: HeaderStatusIconConfig };
  }
}

export {};
