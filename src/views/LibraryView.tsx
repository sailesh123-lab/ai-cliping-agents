import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileAudio,
  FileText,
  Flame,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { LanguageOption } from '../types';
import { formatBytes, formatTime } from '../utils/media';

export function LibraryView() {
  const {
    state,
    activeMediaId,
    setActiveMediaId,
    uploadVideoFile,
    importTranscript,
    deleteMedia,
    queueClipForYouTube,
    toast,
  } = useStudio();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'video' | 'transcript'>('video');
  const [file, setFile] = useState<File | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const [ownershipNote, setOwnershipNote] = useState('');
  const [sourceVideoId, setSourceVideoId] = useState('');
  const [uploading, setUploading] = useState(false);

  const [trTitle, setTrTitle] = useState('');
  const [trFormat, setTrFormat] = useState<'text' | 'srt'>('srt');
  const [trLang, setTrLang] = useState<LanguageOption>('hinglish');
  const [trContent, setTrContent] = useState('');
  const [importing, setImporting] = useState(false);

  const handleVideoUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      toast('Choose a video file first (MP4, MOV, MKV, AVI, WebM).', 'error');
      return;
    }
    if (!authorized) {
      toast('Confirm you own or have permission to process this video.', 'error');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('video', file);
      fd.append('authorizedSource', 'true');
      fd.append('ownershipNote', ownershipNote);
      if (sourceVideoId) fd.append('sourceVideoId', sourceVideoId);
      await uploadVideoFile(fd);
      setFile(null);
      setOwnershipNote('');
      setAuthorized(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleTranscriptImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorized) {
      toast('Confirm authorization before importing this transcript.', 'error');
      return;
    }
    setImporting(true);
    try {
      await importTranscript({
        title: trTitle.trim(),
        content: trContent.trim(),
        format: trFormat,
        language: trLang,
        authorizedSource: true,
        ownershipNote,
        sourceVideoId: sourceVideoId || undefined,
      });
      setTrTitle('');
      setTrContent('');
      setAuthorized(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const mediaList = state?.media ?? [];
  const activeMedia = mediaList.find((m) => m.id === activeMediaId) ?? mediaList[0];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload / Import Card */}
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
            <button
              type="button"
              onClick={() => setTab('video')}
              className={`px-3 py-1.5 rounded-lg text-[13px] font-medium flex items-center gap-1.5 ${
                tab === 'video' ? 'bg-[#8B5CF6]/20 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" /> Upload Video File
            </button>
            <button
              type="button"
              onClick={() => setTab('transcript')}
              className={`px-3 py-1.5 rounded-lg text-[13px] font-medium flex items-center gap-1.5 ${
                tab === 'transcript' ? 'bg-[#8B5CF6]/20 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Import SRT / Transcript
            </button>
          </div>

          {tab === 'video' ? (
            <form onSubmit={handleVideoUpload} className="space-y-3.5">
              <div className="text-[12.5px] text-slate-400">
                Real server-side upload (MP4, MOV, MKV, AVI, WebM) stored on disk for FFprobe
                analysis, audio transcription, and real MP4 Shorts exports.
              </div>
              <input
                type="file"
                accept=".mp4,.mov,.mkv,.avi,.webm,video/*"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="w-full text-[13px] text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-white/[0.08] file:text-white hover:file:bg-white/[0.15]"
              />
              {file && (
                <div className="text-[12px] text-slate-400 num-tab">
                  Selected: {file.name} ({formatBytes(file.size)})
                </div>
              )}
              <select
                value={sourceVideoId}
                onChange={(e) => setSourceVideoId(e.target.value)}
                className="w-full bg-[#08090D] border border-white/[0.1] rounded-xl px-3 py-2 text-[12.5px] text-slate-200"
              >
                <option value="">Optional: Link to a discovered YouTube reference</option>
                {(state?.discoveredVideos ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={ownershipNote}
                onChange={(e) => setOwnershipNote(e.target.value)}
                placeholder="Ownership / creator permission note (e.g. Own recording)"
                className="w-full bg-[#08090D] border border-white/[0.1] rounded-xl px-3.5 py-2 text-[13px] text-white"
              />
              <label className="flex items-start gap-2.5 text-[12.5px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorized}
                  onChange={(e) => setAuthorized(e.target.checked)}
                  className="accent-purple-500 mt-0.5"
                />
                <span>
                  I confirm I own this video or have explicit permission to process and clip it.
                </span>
              </label>
              <button
                type="submit"
                disabled={uploading || !file}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-50 text-white text-[13.5px] font-medium flex items-center justify-center gap-2"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {uploading ? 'Uploading & probing…' : 'Upload Authorized Video'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleTranscriptImport} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={trTitle}
                  onChange={(e) => setTrTitle(e.target.value)}
                  placeholder="Gameplay session title"
                  required
                  className="bg-[#08090D] border border-white/[0.1] rounded-xl px-3 py-2 text-[13px] text-white"
                />
                <div className="flex gap-2">
                  <select
                    value={trFormat}
                    onChange={(e) => setTrFormat(e.target.value as 'text' | 'srt')}
                    className="flex-1 bg-[#08090D] border border-white/[0.1] rounded-xl px-2.5 py-2 text-[12.5px] text-white"
                  >
                    <option value="srt">SRT Subtitles</option>
                    <option value="text">Plain Text</option>
                  </select>
                  <select
                    value={trLang}
                    onChange={(e) => setTrLang(e.target.value as LanguageOption)}
                    className="flex-1 bg-[#08090D] border border-white/[0.1] rounded-xl px-2.5 py-2 text-[12.5px] text-white"
                  >
                    <option value="hinglish">Hinglish</option>
                    <option value="hindi">Hindi</option>
                    <option value="english">English</option>
                    <option value="auto">Auto</option>
                  </select>
                </div>
              </div>
              <textarea
                rows={5}
                value={trContent}
                onChange={(e) => setTrContent(e.target.value)}
                required
                placeholder="Paste timestamped SRT subtitles or Hindi/Hinglish/English gameplay transcript…"
                className="w-full bg-[#08090D] border border-white/[0.1] rounded-xl p-3 text-[12.5px] font-mono text-white"
              />
              <label className="flex items-start gap-2.5 text-[12.5px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorized}
                  onChange={(e) => setAuthorized(e.target.checked)}
                  className="accent-purple-500 mt-0.5"
                />
                <span>I confirm I have permission to analyze this transcript text.</span>
              </label>
              <button
                type="submit"
                disabled={importing}
                className="w-full py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-[13.5px] font-medium"
              >
                {importing ? 'Importing…' : 'Import Authorized Transcript'}
              </button>
            </form>
          )}
        </div>

        {/* Active Video Preview */}
        <div className="glass-card rounded-2xl p-5 flex flex-col gap-3">
          <h2 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
            Selected Source Preview
          </h2>
          {!activeMedia ? (
            <div className="flex-1 flex items-center justify-center border border-dashed border-white/[0.08] rounded-xl text-[13px] text-slate-400 p-8 text-center">
              Upload a gameplay video or import an SRT/transcript to inspect metadata and start
              transcription or clip discovery.
            </div>
          ) : (
            <div className="space-y-3">
              {activeMedia.storedFilename ? (
                <video
                  key={activeMedia.id}
                  controls
                  src={`/api/files/uploads/${activeMedia.storedFilename}`}
                  className="w-full rounded-xl bg-black aspect-video"
                />
              ) : (
                <div className="rounded-xl bg-[#0B0D13] border border-white/[0.07] p-6 text-center text-[13px] text-slate-400">
                  Transcript-only source ({activeMedia.sourceType.replace('_', ' ')}). Ready for AI
                  clip analysis.
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <div className="text-white font-medium truncate">{activeMedia.filename}</div>
                <span className="text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Authorized
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[12px] text-slate-400 num-tab">
                <div>Duration: {formatTime(activeMedia.durationSec)}</div>
                <div>
                  Res: {activeMedia.width ? `${activeMedia.width}×${activeMedia.height}` : '—'}
                </div>
                <div>Size: {formatBytes(activeMedia.fileSizeBytes)}</div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  to="/transcripts"
                  className="px-3.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-[12.5px] text-white flex items-center gap-1.5"
                >
                  <FileAudio className="w-3.5 h-3.5" /> Open Transcript Studio
                </Link>
                <Link
                  to="/candidates"
                  className="px-3.5 py-2 rounded-lg bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 text-[12.5px] text-purple-100 flex items-center gap-1.5"
                >
                  <Flame className="w-3.5 h-3.5" /> Find Viral Clips
                </Link>
                {activeMedia.storedFilename && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await queueClipForYouTube({
                          mediaId: activeMedia.id,
                          uploadFormat: 'long',
                          privacyStatus: state?.settings.automation?.defaultPrivacy ?? 'private',
                        });
                        navigate('/exports');
                      } catch (err) {
                        toast(err instanceof Error ? err.message : 'Failed to queue Long Video.', 'error');
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-[12.5px] text-blue-100 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" /> Upload as Long Video (YouTube)
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Media Library List */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <h3 className="font-[var(--font-display)] font-semibold text-[15px] text-white">
          Library Items ({mediaList.length})
        </h3>
        {mediaList.length === 0 ? (
          <p className="text-[13px] text-slate-400">Your authorized media library is empty.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11.5px] uppercase tracking-wider text-slate-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-2.5 pr-4">Title / File</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Duration</th>
                  <th className="py-2.5 pr-4">Size</th>
                  <th className="py-2.5 pr-4">Transcript</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {mediaList.map((m) => {
                  const hasTr = state?.transcripts.some((t) => t.mediaId === m.id);
                  return (
                    <tr
                      key={m.id}
                      onClick={() => setActiveMediaId(m.id)}
                      className={`cursor-pointer transition-colors ${
                        activeMedia?.id === m.id ? 'bg-[#8B5CF6]/10' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="py-3 pr-4 font-medium text-white max-w-[260px] truncate">
                        {m.filename}
                      </td>
                      <td className="py-3 pr-4 text-slate-300 capitalize">
                        {m.sourceType.replace('_', ' ')}
                      </td>
                      <td className="py-3 pr-4 num-tab text-slate-300">
                        {formatTime(m.durationSec)}
                      </td>
                      <td className="py-3 pr-4 num-tab text-slate-400">
                        {formatBytes(m.fileSizeBytes)}
                      </td>
                      <td className="py-3 pr-4 text-slate-300">{hasTr ? 'Ready' : 'Pending'}</td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteMedia(m.id);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
