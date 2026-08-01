import { useTranslation } from 'react-i18next';

import type { FuelMessage } from '../../utils/fueling.ts';
import { resolveFuelMessage } from './fuelFormat.ts';

interface NoteListProps {
  notes: FuelMessage[];
  /** Smaller type, for notes nested inside a timeline node. */
  dense?: boolean;
}

/**
 * The nutrition engine returns its advice as message identifiers. They are
 * rendered as a bulleted list rather than a paragraph because every line is a
 * separate instruction and gets read on its own.
 */
export default function NoteList({ notes, dense = false }: NoteListProps) {
  const { t } = useTranslation();

  if (notes.length === 0) return null;

  return (
    <ul className={`fuel-notes ${dense ? 'fuel-notes-dense' : ''}`}>
      {notes.map((note) => (
        <li className="card-note" key={note.id}>
          {resolveFuelMessage(t, note)}
        </li>
      ))}
    </ul>
  );
}
