import { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ExternalLink,
  Link2,
  Loader2,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { LanguageOption } from '../types';
import { formatCompactNumber } from '../utils/media';

export function DiscoverView() {
  const {
    state,
    searchGamingVideos,
    inspectYouTubeUrl,
    addVideoToLibrary,
    deleteDiscoveredVideo,
    toast,
  } = useStudio();

  const [query, setQuery] = useState('GTA 6 gameplay Hindi funny moments');
  const [order, setOrder] = useState<'relevance' | 'date' | 'viewCount'>('relevance');
  const [language, setLanguage] = useState<LanguageOption>('hinglish');
  const [maxResults, setMaxResults] = useState(8);
  const [gamingCategory, setGamingCategory] = useState(true);
  const [useTavily, setUseTavily] = useState(true);
  const [searching, setSearching] = useState(false);
  const [lastMeta, setLastMeta] = useState<string>('');
  const [searchError, setSearchError] = useState<string>('');

  const [pasteUrl, setPasteUrl] = useState('');
  const [inspecting, setInspecting] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError('');
    try {
      const res = await searchGamingVideos({
        query: query.trim(),
        order,
        language,
        gamingCategory,
        maxResults,
        useTavily,
      });
      setLastMeta(
        `Returned ${res.videos.length} video(s) via ${res.sourcesUsed.join(' + ')}` +
          (res.warnings.length ? ` · Warnings: ${res.warnings.join('; ')}` : '')
      );
      toast(`Found ${res.videos.length} gaming video(s).`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discovery search failed.';
      setSearchError(msg);
      toast(msg, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteUrl.trim()) return;
    setInspecting(true);
    try {
      const vid = await inspectYouTubeUrl(pasteUrl.trim());
      setPasteUrl('');
      toast(`Inspected metadata for "${vid.title}"`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'URL inspection failed.', 'error');
    } finally {
      setInspecting(false);
    }
  };

  const videos = state?.discoveredVideos ?? [];

  return (
    <div className="space-y-6">
      {/* Search + Paste URL Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={handleSearch} className="lg:col-span-2 glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
              Search Gaming Videos (YouTube Data API v3 + Tavily)
            </h2>
            <span className="text-[11.5px] text-slate-400">videoCategoryId=20</span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="GTA 6 Hindi gameplay, GTA 5 funny NPC moments…"
              className="flex-1 bg-[#08090D] border border-white/[0.12] focus:border-[#3B82F6] focus:outline-none rounded-xl px-4 py-2.5 text-[13.5px] text-white"
            />
            <button
              type="submit"
              disabled={searching}
              className="px-5 py-2.5 rounded-xl bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-[13px] font-medium flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Discover
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-slate-300">
            <label className="flex items-center gap-1.5">
              <span className="text-slate-400">Sort</span>
              <select
                value={order}
                onChange={(e) => setOrder(e.target.value as 'relevance' | 'date' | 'viewCount')}
                className="bg-[#08090D] border border-white/[0.1] rounded-lg px-2 py-1 text-slate-200"
              >
                <option value="relevance">Relevance</option>
                <option value="date">Newest</option>
                <option value="viewCount">Most Viewed</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-slate-400">Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="bg-[#08090D] border border-white/[0.1] rounded-lg px-2 py-1 text-slate-200"
              >
                <option value="hinglish">Hinglish</option>
                <option value="hindi">Hindi</option>
                <option value="english">English</option>
                <option value="auto">Auto</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-slate-400">Limit</span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxResults}
                onChange={(e) => setMaxResults(Number(e.target.value) || 8)}
                className="w-16 bg-[#08090D] border border-white/[0.1] rounded-lg px-2 py-1 text-slate-200 num-tab"
              />
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={gamingCategory}
                onChange={(e) => setGamingCategory(e.target.checked)}
                className="accent-purple-500"
              />
              Gaming Category (20)
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useTavily}
                onChange={(e) => setUseTavily(e.target.checked)}
                className="accent-purple-500"
              />
              Include Tavily Search
            </label>
          </div>

          {lastMeta && <p className="text-[12px] text-emerald-400">{lastMeta}</p>}
          {searchError && <p className="text-[12px] text-red-400">{searchError}</p>}
        </form>

        <form onSubmit={handleInspect} className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-white flex items-center gap-2">
              <Link2 className="w-4 h-4 text-purple-400" /> Inspect YouTube URL
            </h2>
            <p className="text-[12.5px] text-slate-400 leading-relaxed">
              Reads public metadata safely via oEmbed / YouTube API. Third-party videos are never
              auto-downloaded.
            </p>
            <input
              type="url"
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full bg-[#08090D] border border-white/[0.12] focus:border-[#8B5CF6] focus:outline-none rounded-xl px-3.5 py-2.5 text-[13px] text-white"
            />
          </div>
          <button
            type="submit"
            disabled={inspecting || !pasteUrl.trim()}
            className="w-full py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-50 text-[13px] font-medium text-white"
          >
            {inspecting ? 'Inspecting…' : 'Inspect Link Metadata'}
          </button>
        </form>
      </div>

      {/* Results Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-[13px] text-slate-400">
          <span>{videos.length} discovered video reference(s)</span>
          <span className="flex items-center gap-1.5 text-[12px]">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-400" /> Upload authorized file in My Video Library before clipping
          </span>
        </div>

        {videos.length === 0 ? (
          <div className="glass-card rounded-2xl py-16 text-center text-slate-400 text-[14px]">
            Run a search above or paste a YouTube URL to build your gaming research queue.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {videos.map((v) => (
              <div key={v.id} className="glass-card rounded-xl overflow-hidden flex flex-col">
                <div className="aspect-video bg-[#0B0D13] relative">
                  {v.thumbnailUrl ? (
                    <img
                      src={v.thumbnailUrl}
                      alt={v.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-600 text-[12px]">
                      No thumbnail
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col gap-3">
                  <div className="space-y-1">
                    <h3 className="font-medium text-[14px] text-white line-clamp-2 leading-snug">
                      {v.title}
                    </h3>
                    <div className="text-[12px] text-slate-400 flex flex-wrap gap-x-2">
                      <span>{v.channelName}</span>
                      {v.viewCount !== undefined && (
                        <span className="num-tab">· {formatCompactNumber(v.viewCount)} views</span>
                      )}
                      {v.durationText && <span className="num-tab">· {v.durationText}</span>}
                    </div>
                  </div>

                  <div className="text-[11.5px] text-slate-400 mt-auto">
                    Source: {v.discoverySource.replace('_', ' ')} ·{' '}
                    <span
                      className={
                        v.permissionStatus === 'authorized_upload' ||
                        v.permissionStatus === 'authorized_transcript'
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }
                    >
                      {v.permissionStatus.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                    <button
                      type="button"
                      disabled={v.inLibrary}
                      onClick={() => void addVideoToLibrary(v.id)}
                      className="flex-1 py-1.5 rounded-lg text-[12px] font-medium bg-white/[0.05] hover:bg-white/[0.1] disabled:text-emerald-400 text-white flex items-center justify-center gap-1.5"
                    >
                      {v.inLibrary ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> In Library
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5" /> Save Reference
                        </>
                      )}
                    </button>
                    <a
                      href={v.youtubeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-300"
                      title="Open on YouTube"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void deleteDiscoveredVideo(v.id)}
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-red-500/20 text-slate-400 hover:text-red-300"
                      title="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
