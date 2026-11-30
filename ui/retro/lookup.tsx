import { Button, Text } from '@mantine/core';
import { Dialog, DialogActions } from '@ein/ui/components';
import { formatDate, shq } from '@ein/ui/lib';
import { currentUser, execCommand } from '@ein/ui/signals';
import { useState } from 'react';
import type { GameDialog } from '@games/adapter';
import type { Game } from '../../lib/api.ts';

/**
 * Look up again, in the ⋮ menu of a game's page, for the administrator, whom only `retro-lookup` is
 * for: says what the game was found as, and looks it up in libretro's database once more, fetching
 * its box art when it has none, after which the page reads the game again.
 */
export const lookupDialog: GameDialog<Game> = {
  label: 'Look up again',
  icon: 'database-search',
  has: (game) => currentUser.value?.admin === true && game.state === 'installed',
  Dialog: ({ game, opened, onClose, onChanged }) => opened ? <LookupForm game={game} onClose={onClose} onChanged={onChanged} /> : null,
};

/** What the last lookup of `game` found, as a sentence. */
function lastLookup(game: Game): string {
  if (!game.lookup) return 'It has not been looked up yet.';
  const at = formatDate(game.lookup.at);
  return game.lookup.found ? `On ${at} it was found as ${game.official}.` : `On ${at} the database did not know it: an unlicensed game, a hack, or a dump it lacks.`;
}

function LookupForm({ game, onClose, onChanged }: { game: Game; onClose(): void; onChanged(): void }) {
  const [running, setRunning] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const lookUp = async () => {
    setRunning(true);
    setProblem(null);
    try {
      const [looked] = await execCommand<{ path: string; name: string | null }[]>(`retro-lookup --again ${shq(game.path)}`);
      setAnswer(looked?.name ?? '');
      onChanged();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setRunning(false);
    }
  };
  const close = () => {
    if (!running) onClose();
  };
  return (
    <Dialog opened onClose={close} title={`Look up ${game.title}`} icon='database-search' floating onSubmit={() => void lookUp()}>
      <Text size='sm'>
        The game is looked up in libretro's database by its checksum, for its name, year, developer, publisher, genre and players, and its box art is fetched from
        libretro-thumbnails when it has no picture of its own. Both are on GitHub.
      </Text>
      <Text size='sm' data-retro-lookup-last>{lastLookup(game)}</Text>
      {answer !== null && <Text size='sm' fw={600} data-retro-lookup-answer>{answer === '' ? 'The database does not know it.' : `Found as ${answer}.`}</Text>}
      {problem && <Text size='sm' c='red.5' style={{ whiteSpace: 'pre-wrap' }} data-retro-lookup-problem>{problem}</Text>}
      <DialogActions>
        <Button variant='default' onClick={close} disabled={running}>{answer === null ? 'Cancel' : 'Close'}</Button>
        <Button type='submit' loading={running} data-retro-lookup>Look up</Button>
      </DialogActions>
    </Dialog>
  );
}
