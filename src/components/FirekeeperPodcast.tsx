import { useId, useState } from 'react';
import { ExternalLink, Headphones } from 'lucide-react';

const spotifyShowId = '65AeUfimOC98HYB5fmuEbk';
const spotifyShowUrl = `https://open.spotify.com/show/${spotifyShowId}`;

export function FirekeeperPodcastPlayer() {
  return (
    <iframe
      title="เครื่องเล่นพอดแคสต์ FIREKEEPER THEORY บน Spotify"
      src={`https://open.spotify.com/embed/show/${spotifyShowId}`}
      height={352}
      loading="lazy"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      className="block w-full rounded-xl border-0"
    />
  );
}

export function FirekeeperPodcast({ isLight }: { isLight: boolean }) {
  const titleId = useId();
  const playerId = useId();
  const [open, setOpen] = useState(false);

  return (
    <section id="firekeeper-podcast" aria-labelledby={titleId}
      className={`mt-8 max-w-5xl scroll-mt-24 rounded-2xl border p-4 sm:p-6 ${isLight ? 'border-slate-200 bg-white' : 'border-slate-800 bg-slate-900'}`}>
      <div className="flex items-start gap-3">
        <Headphones className="mt-1 h-6 w-6 shrink-0 text-amber-500" aria-hidden="true" />
        <div>
          <p className={`text-xs font-semibold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>พอดแคสต์บน Spotify</p>
          <h2 id={titleId} className="mt-1 text-lg font-bold">FIREKEEPER THEORY</h2>
          <p className={`mt-1 text-sm ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>เลือกตอนแล้วกดเล่นได้จากหน้านี้ เครื่องเล่นจะเชื่อมต่อ Spotify เมื่อคุณเปิด</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" aria-controls={playerId} aria-expanded={open} onClick={() => setOpen(value => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400">
          {open ? 'ปิดเครื่องเล่น' : 'เปิดเครื่องเล่น Spotify'}
        </button>
        <a href={spotifyShowUrl} target="_blank" rel="noopener noreferrer"
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${isLight ? 'border-slate-300 hover:bg-slate-50' : 'border-slate-700 hover:bg-slate-800'}`}>
          เปิดใน Spotify <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
      <div id={playerId} hidden={!open} className="mt-4">
        {open && <FirekeeperPodcastPlayer />}
      </div>
    </section>
  );
}
