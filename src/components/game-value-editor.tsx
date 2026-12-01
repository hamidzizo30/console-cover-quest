import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, inputClass, Modal, StatusBanner } from './game-shelf';
import { validGameValues, type GameOverride } from '@/lib/game-values';
import type { ConsoleId, Game } from '@/lib/consoles';

export function GameValueEditor({ game, consoleId, onClose, onSave }: { game: Game; consoleId: ConsoleId; onClose: () => void; onSave: (value: GameOverride) => Promise<void> }) {
  const [size, setSize] = useState(String(game.size ?? 1));
  const [price, setPrice] = useState(String(game.price ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!validGameValues(Number(size), Number(price))) { setError('Enter storage above 0 GB (up to 10,000) and a whole-number price from 0 to 10,000,000 DA.'); return; }
    setBusy(true); setError(null);
    try { await onSave({ consoleId, gameKey: game.title, size: Number(size), price: Number(price) }); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save game values.'); }
    finally { setBusy(false); }
  }
  return <Modal title={game.title} onClose={onClose}><form onSubmit={submit} className="space-y-4">
    {error && <StatusBanner tone="error">{error}</StatusBanner>}
    <Field label="Storage (GB)" htmlFor="game-storage"><input id="game-storage" type="number" inputMode="decimal" min="0.01" max="10000" step="any" required className={inputClass} value={size} onChange={e => setSize(e.target.value)} /></Field>
    <Field label="Price (DA)" htmlFor="game-price"><input id="game-price" type="number" inputMode="numeric" min="0" max="10000000" step="1" required className={inputClass} value={price} onChange={e => setPrice(e.target.value)} /></Field>
    <Button type="submit" className="w-full" disabled={busy}><Save />{busy ? 'Saving…' : 'Save changes'}</Button>
  </form></Modal>;
}