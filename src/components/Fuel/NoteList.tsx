interface NoteListProps {
  notes: string[];
  /** Smaller type, for notes nested inside a timeline node. */
  dense?: boolean;
}

/**
 * The nutrition engine returns its advice as sentences. They are rendered as a
 * bulleted list rather than a paragraph because every line is a separate
 * instruction and gets read on its own.
 */
export default function NoteList({ notes, dense = false }: NoteListProps) {
  if (notes.length === 0) return null;

  return (
    <ul className={`fuel-notes ${dense ? 'fuel-notes-dense' : ''}`}>
      {notes.map((note) => (
        <li className="card-note" key={note}>
          {note}
        </li>
      ))}
    </ul>
  );
}
