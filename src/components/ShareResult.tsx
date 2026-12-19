import { useEffect, useMemo, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { Modal } from './Modal';
import { cardFileName, renderResultPng, resultFacts, shareText, siteUrl, xIntentUrl } from '@/lib/share';
import type { MatchupView } from '@/lib/types';

type Note = { kind: 'ok' | 'info' | 'error'; text: string } | null;

export interface CardSource {
  eyebrow: string; title: string; text: string; url: string; fileName: string; alt: string;
  /** Draws the card and returns it as a PNG. */
  render: () => Promise<Blob>;
}

/** A card picture, ready to post. "Share to X" opens X's composer with the words and the link filled in. */
export function ShareCardDialog({ open, onClose, card, note: extra }: { open: boolean; onClose: () => void; card: CardSource; note?: string }) {
  const [png, setPng] = useState<{ blob: Blob; src: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const { text, url, render } = card;
  const renderRef = useRef(render); renderRef.current = render;

  useEffect(() => {
    if (!open) return;
    let alive = true; let made: string | null = null;
    setPng(null); setFailed(false); setNote(null);
    renderRef.current()
      .then((blob) => { if (!alive) return; made = URL.createObjectURL(blob); setPng({ blob, src: made }); })
      .catch(() => alive && setFailed(true));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [open, card.fileName]);

  const file = () => new File([png!.blob], card.fileName, { type: 'image/png' });
  const canShareFile = !!png && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file()] });
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;

  /** Puts the picture on the clipboard, so it can be pasted into the post. */
  async function copyImage(): Promise<boolean> {
    if (!png || !canCopy) return false;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.blob })]); return true; } catch { return false; }
  }
  function toX() {
    const win = window.open(xIntentUrl(text, url), '_blank', 'noopener,noreferrer');   // opened straight from the click, so it is not blocked
    if (!win) { setNote({ kind: 'error', text: 'Your browser blocked the pop-up. Allow pop-ups for this site and try again.' }); return; }
    // X's composer cannot take a picture from a link, so the picture goes on the clipboard: paste it into the post.
    copyImage().then((ok) => setNote(ok
      ? { kind: 'ok', text: 'X is open with your post. The picture is copied: paste it into the post (Ctrl+V, or ⌘+V on a Mac).' }
      : { kind: 'info', text: 'X is open with your post. Save the picture here and attach it to the post.' }));
  }
  function save() {
    if (!png) return;
    const a = document.createElement('a'); a.href = png.src; a.download = card.fileName; document.body.appendChild(a); a.click(); a.remove();
    setNote({ kind: 'ok', text: 'Saved. Attach it to your post.' });
  }
  async function copy() { setNote((await copyImage()) ? { kind: 'ok', text: 'Picture copied. Paste it into your post.' } : { kind: 'error', text: 'This browser would not copy the picture. Save it instead.' }); }
  async function share() {
    try { await navigator.share({ files: [file()], text: `${text} ${url}` }); }
    catch (e) { if ((e as Error)?.name !== 'AbortError') setNote({ kind: 'error', text: 'Sharing was not possible here. Save the picture instead.' }); }
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="share-title" wide>
      <p className="label text-blood-bright">{card.eyebrow}</p>
      <h2 id="share-title" className="display mt-2 text-3xl sm:text-4xl">{card.title}</h2>
      <div className="mt-4 aspect-[1200/675] w-full overflow-hidden border border-white/10 bg-black/40" data-testid="share-preview">
        {png ? <img src={png.src} alt={card.alt} className="h-full w-full" />
          : <p className="grid h-full place-items-center px-4 text-center text-sm text-bone-dim">{failed ? 'Your browser could not draw the picture.' : 'Drawing the picture…'}</p>}
      </div>
      <p className="mt-3 text-sm text-bone-dim" data-testid="share-text">{text} <span className="font-mono text-bone">{url}</span></p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={toX} className="btn-red px-5 py-3" data-testid="share-x">Share to X</button>
        <button type="button" onClick={save} disabled={!png} className="btn-ghost px-5 py-3 disabled:opacity-40">Save picture</button>
        {canCopy && <button type="button" onClick={copy} disabled={!png} className="btn-ghost px-5 py-3 disabled:opacity-40">Copy picture</button>}
        {canShareFile && <button type="button" onClick={share} className="btn-ghost px-5 py-3">Share picture…</button>}
      </div>
      <p className={`mt-3 min-h-[1.25rem] text-sm ${note?.kind === 'error' ? 'text-blood-bright' : 'text-bone-dim'}`} role="status" data-testid="share-note">{note?.text}</p>
      <p className="mt-1 text-xs text-bone-mute">{extra ?? 'The picture is drawn on your device and never uploaded. It uses no album art, only the song titles and the result.'}</p>
    </Modal>
  );
}

function ShareDialog({ open, onClose, matchup }: { open: boolean; onClose: () => void; matchup: MatchupView }) {
  const facts = useMemo(() => resultFacts(matchup), [matchup]);
  const url = useRef(siteUrl());
  const card = useMemo<CardSource | null>(() => facts && ({
    eyebrow: `Day ${facts.day} result`, title: 'Share this result', text: shareText(facts), url: url.current, fileName: cardFileName(facts),
    alt: `Result card for day ${facts.day}: ${shareText(facts)}`, render: () => renderResultPng(facts, url.current),
  }), [facts]);
  if (!card) return null;
  return <ShareCardDialog open={open} onClose={onClose} card={card} />;
}

/** "Share result": only for a matchup whose result is public. */
export function ShareResultButton({ matchup, className = '' }: { matchup: MatchupView | null; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!resultFacts(matchup)) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`label inline-flex items-center gap-2 border border-white/20 px-3 py-2 text-bone hover:border-white/60 hover:bg-white/5 ${className}`} data-testid="share-open">
        <Share2 size={14} aria-hidden /> Share result
      </button>
      <ShareDialog open={open} onClose={() => setOpen(false)} matchup={matchup!} />
    </>
  );
}
