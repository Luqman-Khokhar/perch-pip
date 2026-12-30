import { h } from '../shared/dom.ts';
import { createOverlay } from './overlay.ts';

const SHOW_MS = 6000;

export interface ToastAction {
  label: string;
  run(): void;
}

let dismissCurrent: (() => void) | undefined;

export function showToast(text: string, action?: ToastAction): void {
  dismissCurrent?.();
  const { host, shadow } = createOverlay('toast');
  Object.assign(host.style, { left: '50%', bottom: '32px', translate: '-50% 0' });

  const toast = h(document, 'div', { class: 'toast', role: 'status' }, h(document, 'span', {}, text));
  const timer = setTimeout(() => dismiss(), SHOW_MS);
  const dismiss = (): void => {
    clearTimeout(timer);
    host.remove();
    dismissCurrent = undefined;
  };
  if (action) {
    const button = h(document, 'button', { type: 'button' }, action.label);
    button.addEventListener('click', () => {
      dismiss();
      action.run();
    });
    toast.append(button);
  }
  shadow.append(toast);
  document.documentElement.append(host);
  dismissCurrent = dismiss;
}
