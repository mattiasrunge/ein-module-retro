import { TablerIcon } from '@ein/ui/components';
import { Group, Kbd, Stack, Text, UnstyledButton } from '@mantine/core';

/** How the page goes fullscreen, which the Fullscreen row does too: whether it can now, and the toggle. */
export type Fullscreen = { disabled: boolean; toggle(): void };

/** A key of the page's own, beside the pad's: the key, its icon and what it does. */
type Shortcut = { key: string; icon: string; label: string };

/** Save the machine where it is, and go back there (`STATE_KEYS`), and the games page's fullscreen. */
const SHORTCUTS: Shortcut[] = [
  { key: 'F2', icon: 'device-floppy', label: 'Save' },
  { key: 'F4', icon: 'history', label: 'Load' },
  { key: 'F11', icon: 'maximize', label: 'Fullscreen' },
];

/**
 * The keys beside the pad's, a row each: F2 and F4, which save the machine and go back to it, and
 * F11, whose row is a button for fullscreen as well when `fullscreen` is given.
 */
export function Shortcuts({ fullscreen }: { fullscreen?: Fullscreen }) {
  return (
    <Stack gap={4} data-retro-shortcuts>
      {SHORTCUTS.map(({ key, icon, label }) => {
        const row = (
          <Group gap={8} wrap='nowrap' px={6} py={4}>
            <Kbd size='xs' style={{ minWidth: 34, textAlign: 'center' }}>{key}</Kbd>
            <TablerIcon name={icon} size={16} />
            <Text size='xs' c='gray.2' style={{ whiteSpace: 'nowrap' }}>{label}</Text>
          </Group>
        );
        if (key !== 'F11' || !fullscreen) return <div key={key}>{row}</div>;
        return (
          <UnstyledButton
            key={key}
            onClick={fullscreen.toggle}
            disabled={fullscreen.disabled}
            title={fullscreen.disabled ? 'Fullscreen, once the game runs' : 'Fullscreen'}
            data-retro-fullscreen
            className='retro-shortcut-button'
            style={{ borderRadius: 6, opacity: fullscreen.disabled ? 0.5 : 1 }}
          >
            {row}
          </UnstyledButton>
        );
      })}
      <style>{'.retro-shortcut-button:not(:disabled):hover { background: rgba(255, 255, 255, 0.1); }'}</style>
    </Stack>
  );
}
