import { usePhone } from '@ein/ui/hooks';
import { GamePage } from '@games/page';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { SYSTEMS } from '../../lib/systems.ts';
import { adapter } from '../adapter.ts';
import { hasPad, KeyPad } from '../retro/pad.tsx';

export { gamePageHandle as handle } from '@games/page';

/** The narrowest header the pad is drawn in, beside the title on its left and the buttons on its right. */
const MIN_HEADER = 1000;

/** The widest the pad is drawn. */
const PAD_MAX = 360;

/**
 * `/games/retro/:game`: a console's game, on the Games page's page for a game, with the console's
 * pad in the middle of its header where a keyboard plays: the player's keys on its buttons, to
 * change there (`KeyPad`).
 */
export default function Game() {
  const { game = '' } = useParams();
  const family = SYSTEMS.find((system) => game.startsWith(`${system.id}-`))?.id;
  const page = useRef<HTMLDivElement>(null);
  const header = useHeader(page);
  const phone = usePhone();
  const keyboard = useKeyboard();
  const wide = useWidth(header) >= MIN_HEADER;
  return (
    <div ref={page} style={{ display: 'contents' }}>
      <GamePage adapter={adapter} />
      {header && family && hasPad(family) && !phone && keyboard && wide && createPortal(
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: `clamp(260px, 28%, ${PAD_MAX}px)`,
            zIndex: 2,
          }}
        >
          {/* The title and the lines under it keep to the header's left half, clear of the pad. */}
          <style>
            {`header.mrx-entity-header:has([data-retro-pad]) .mrx-entity-header-copy > :not(.mrx-entity-header-controls) { max-width: calc(50% - ${PAD_MAX / 2 + 24}px); }`}
          </style>
          <KeyPad family={family} />
        </div>,
        header,
      )}
    </div>
  );
}

/** The games page's header, once it is drawn under `page`. */
function useHeader(page: React.RefObject<HTMLDivElement | null>): HTMLElement | undefined {
  const [header, setHeader] = useState<HTMLElement>();
  useEffect(() => {
    const find = () => setHeader(page.current?.querySelector<HTMLElement>('header.mrx-entity-header') ?? undefined);
    find();
    const observer = new MutationObserver(find);
    if (page.current) observer.observe(page.current, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [page]);
  return header;
}

/** The width of `element`, as it changes. */
function useWidth(element: HTMLElement | undefined): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

/** Whether the page is likely played with a keyboard: there is a mouse, which hovers. */
function useKeyboard(): boolean {
  const [query] = useState(() => globalThis.matchMedia?.('(hover: hover) and (pointer: fine)'));
  const [matches, setMatches] = useState(query?.matches ?? true);
  useEffect(() => {
    if (!query) return;
    const onChange = () => setMatches(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
