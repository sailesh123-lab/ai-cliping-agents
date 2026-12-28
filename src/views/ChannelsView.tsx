import { useState } from 'react';
import { ExternalLink, Plus, Radio, Trash2 } from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export function ChannelsView() {
  const { state, addChannel, deleteChannel, toast } = useStudio();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [language, setLanguage] = useState('hinglish');
  const [gameFocus, setGameFocus] = useState('GTA 6 / GTA 5');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !url.trim()) return;
    setSaving(true);
    try {
      await addChannel({
        channelTitle: title.trim(),
        channelUrl: url.trim(),
        language,
        gameFocus,
        notes,
      });
      setTitle('');
      setUrl('');
      setNotes('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save channel.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const channels = state?.channels ?? [];

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="glass-card rounded-2xl p-5 space-y-4">
        <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
          Track Gaming Creator Channel
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Channel name"
            className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[13px] text-white"
            required
          />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://youtube.com/@channel"
            className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[13px] text-white"
            required
          />
          <input
            type="text"
            value={gameFocus}
            onChange={(e) => setGameFocus(e.target.value)}
            placeholder="Game focus (GTA 6, GTA 5)"
            className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[13px] text-white"
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[13px] text-white"
          >
            <option value="hinglish">Hinglish</option>
            <option value="hindi">Hindi</option>
            <option value="english">English</option>
            <option value="auto">Auto</option>
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes (permissions, commentary style, schedule)…"
            className="flex-1 bg-[#08090D] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-[13px] text-white"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[13px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Add Channel
          </button>
        </div>
      </form>

      {channels.length === 0 ? (
        <div className="glass-card rounded-2xl py-16 text-center text-slate-400 text-[14px]">
          No gaming channels saved yet. Channels found during discovery automatically appear here.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {channels.map((ch) => (
            <div key={ch.id} className="glass-card rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 flex items-center justify-center shrink-0">
                    <Radio className="w-4 h-4 text-purple-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px] text-white truncate">
                      {ch.channelTitle}
                    </div>
                    <div className="text-[11.5px] text-slate-400 truncate">
                      {ch.gameFocus} · {ch.language} · {ch.source.replace('_', ' ')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteChannel(ch.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {ch.notes && <p className="text-[12.5px] text-slate-300">{ch.notes}</p>}
              <a
                href={ch.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[12px] text-blue-400 hover:text-blue-300"
              >
                Open Channel <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
