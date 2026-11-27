import { Dialog, TablerIcon } from '@ein/ui/components';
import { usePhone } from '@ein/ui/hooks';
import { GamePage } from '@games/page';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { SYSTEMS } from '../../lib/systems.ts';
import { adapter } from '../adapter.ts';
import { hasPad, KeyPad } from '../retro/pad.tsx';

export { gamePageHandle as handle } from '@games/page';

/** The narrowest header the pad is drawn in, beside the title on its left and the buttons on its right. */
const MIN_HEADER = 1000;

/** The widest the pad's panel is drawn. */
const PAD_MAX = 420;

/**
 * `/games/retro/:game`: a console's game, on the Games page's page for a game, with the console's
 * pad where a keyboard plays, with the player's keys on its buttons (`KeyPad`): to see in the middle
 * of the header, on a dark panel of its own, where the header is wide enough, and to change in the
 * dialog that Keys in the header's ⋮ menu opens.
 */
export default function Game() {
  const { game = '' } = useParams();
  const family = SYSTEMS.find((system) => game.startsWith(`${system.id}-`))?.id;
  const page = useRef<HTMLDivElement>(null);
  const header = useHeader(page);
  const phone = usePhone();
  const keyboard = useKeyboard();
  const wide = useWidth(header) >= MIN_HEADER;
  const padded = !!family && hasPad(family) && !phone && keyboard;
  const menu = useMenuSlot(page, padded);
  const [keys, setKeys] = useState(false);
  return (
    <div ref={page} style={{ display: 'contents' }}>
      <GamePage adapter={adapter} />
      {header && padded && wide && createPortal(
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: `clamp(300px, 31%, ${PAD_MAX}px)`,
            zIndex: 2,
            padding: '8px 14px',
            borderRadius: 12,
            background: 'rgba(12, 12, 16, 0.68)',
            backdropFilter: 'blur(6px)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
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
      {menu && createPortal(<MenuEntry slot={menu} onClick={() => setKeys(true)} />, menu.slot)}
      {padded && (
        <Dialog opened={keys} onClose={() => setKeys(false)} title='Keys' icon='keyboard' size='md'>
          <KeyPad family={family} editable />
        </Dialog>
      )}
    </div>
  );
}

/** The games page's header, once it is drawn under `page`. */
function useHeader(page: RefObject<HTMLDivElement | null>): HTMLElement | undefined {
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

/** The header's ⋮ menu while it is open: its button, and a place at the top of its list for Keys. */
type MenuSlot = { target: HTMLElement; dropdown: HTMLElement; slot: HTMLElement };

/**
 * The games page's ⋮ menu under `page` while it is open, with a place made at the top of its list,
 * when `wanted`. The list is drawn outside the page (a portal), so the document is watched for it.
 */
function useMenuSlot(page: RefObject<HTMLDivElement | null>, wanted: boolean): MenuSlot | undefined {
  const [menu, setMenu] = useState<MenuSlot>();
  useEffect(() => {
    if (!wanted) return;
    let current: MenuSlot | undefined;
    const check = () => {
      const target = page.current?.querySelector<HTMLElement>('[data-game-controls] [aria-label="More actions"]');
      const id = target?.getAttribute('aria-expanded') === 'true' ? target.getAttribute('aria-controls') : null;
      const dropdown = id ? document.getElementById(id) : null;
      if (current && current.dropdown === dropdown && dropdown.contains(current.slot)) return;
      current?.slot.remove();
      current = undefined;
      if (target && dropdown) {
        const slot = document.createElement('div');
        dropdown.prepend(slot);
        current = { target, dropdown, slot };
      }
      setMenu(current);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
    check();
    return () => {
      observer.disconnect();
      current?.slot.remove();
      setMenu(undefined);
    };
  }, [page, wanted]);
  return menu;
}

/** Keys, as an item of the ⋮ menu, drawn as its other items are: it closes the menu and opens the dialog. */
function MenuEntry({ slot, onClick }: { slot: MenuSlot; onClick(): void }) {
  const item = slot.dropdown.querySelector<HTMLElement>('[role="menuitem"]:not([data-retro-keys])');
  const [section, label] = item ? [...item.children] : [];
  return (
    <button
      type='button'
      role='menuitem'
      tabIndex={-1}
      className={item?.className}
      data-retro-keys
      onClick={() => {
        slot.target.click();
        onClick();
      }}
    >
      <div className={section?.className} data-position='left'>
        <TablerIcon name='keyboard' size={16} />
      </div>
      <div className={label?.className}>Keys</div>
    </button>
  );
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
