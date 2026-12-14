import { bn, type MessageKey } from './bn';

export type { MessageKey };

/** Every word on a screen comes through here, never typed into a component. English joins later. */
export function t(key: MessageKey): string {
  return bn[key];
}
