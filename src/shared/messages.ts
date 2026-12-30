export type Message = { type: 'focus-tab' } | { type: 'open-options' } | { type: 'install-bridge' };

/** Fire and forget. The worker may be gone after an extension update, which is not an error here. */
export function send(message: Message): void {
  if (!isExtensionAlive()) return;
  chrome.runtime.sendMessage(message).catch(() => undefined);
}

/** False in pages that still run a content script from before an update or reload. */
export function isExtensionAlive(): boolean {
  // The typings say this is always set, but Chrome clears it when the extension goes away.
  return Boolean((chrome.runtime as { id?: string } | undefined)?.id);
}
