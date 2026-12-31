export type Command =
  | { do: 'play' | 'mute' | 'captions' | 'replay' | 'skip' | 'next' | 'fit' }
  | { do: 'seek'; by: number }
  | { do: 'jump'; to: number }
  | { do: 'volume'; by: number }
  | { do: 'rate'; by: 1 | -1 };

export type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;

const VOLUME_STEP = 0.05;
const LONG_SEEK = 10;

/** Same keys as YouTube, so nothing new to learn. */
export function commandFor(event: KeyPress, seekStep: number): Command | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (/^\d$/.test(key)) return { do: 'jump', to: Number(key) / 10 };
  switch (key) {
    case ' ':
    case 'k':
      return { do: 'play' };
    case 'arrowleft':
      return { do: 'seek', by: -seekStep };
    case 'arrowright':
      return { do: 'seek', by: seekStep };
    case 'j':
      return { do: 'seek', by: -LONG_SEEK };
    case 'l':
      return { do: 'seek', by: LONG_SEEK };
    case 'home':
      return { do: 'jump', to: 0 };
    case 'arrowup':
      return { do: 'volume', by: VOLUME_STEP };
    case 'arrowdown':
      return { do: 'volume', by: -VOLUME_STEP };
    case '>':
      return { do: 'rate', by: 1 };
    case '<':
      return { do: 'rate', by: -1 };
    case 'm':
      return { do: 'mute' };
    case 'c':
      return { do: 'captions' };
    case 'r':
      return { do: 'replay' };
    case 's':
      return { do: 'skip' };
    case 'n':
      return { do: 'next' };
    case 'f':
      return { do: 'fit' };
    default:
      return null;
  }
}
