import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  QrCode,
  Send,
  Share2,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useStudio } from '../context/StudioContext';
import type { ExportedClip, YouTubeUploadRecord } from '../types';
import { formatBytes, formatTime, relativeDate } from '../utils/media';

function PhoneQrModal({ clip, onClose }: { clip: ExportedClip; onClose: () => void }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const directUrl = `${window.location.origin}${clip.downloadUrl}?download=1`;

  useEffect(() => {
    QRCode.toDataURL(directUrl, { width: 240, margin: 2, color: { dark: '#08090D', light: '#FFFFFF' } })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [directUrl]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(directUrl).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-card rounded-2xl max-w-sm w-full p-6 space-y-4 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-white font-semibold text-[15px]">
          <Smartphone className="w-4 h-4 text-purple-400" /> Send to Your Phone
        </div>
        <p className="text-[12.5px] text-slate-400 leading-relaxed">
          Scan this QR code with your phone camera to open and save{' '}
          <strong className="text-slate-200">{clip.title}</strong> directly as an MP4.
        </p>
        <div className="bg-white rounded-xl p-3 flex items-center justify-center mx-auto w-fit">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="Phone download QR code" className="w-52 h-52" />
          ) : (
            <div className="w-52 h-52 flex items-center justify-center text-slate-500 text-sm">
              Generating QR…
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <input
            readOnly
            value={directUrl}
            className="flex-1 bg-[#08090D] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[11.5px] font-mono text-slate-300"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-[12px] flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
        </div>
      </div>
    </div>
  );
}

function YouTubeDraftCard({
  draft,
  onSave,
  onApprove,
  onDelete,
  uploadConfigured,
}: {
  draft: YouTubeUploadRecord;
  onSave: (
    id: string,
    patch: Partial<
      Pick<YouTubeUploadRecord, 'title' | 'description' | 'hashtags' | 'privacyStatus' | 'uploadFormat'>
    >
  ) => Promise<void>;
  onApprove: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onDelete: (id: string) => Promise<void>;
  uploadConfigured: boolean;
}) {
  const [uploadFormat, setUploadFormat] = useState<'short' | 'long'>(draft.uploadFormat ?? 'short');
  const [title, setTitle] = useState(draft.title);
  const [description, setDescription] = useState(draft.description);
  const [hashtagsText, setHashtagsText] = useState(draft.hashtags.join(' '));
  const [privacy, setPrivacy] = useState(draft.privacyStatus);
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setUploadFormat(draft.uploadFormat ?? 'short');
    setTitle(draft.title);
    setDescription(draft.description);
    setHashtagsText(draft.hashtags.join(' '));
    setPrivacy(draft.privacyStatus);
  }, [draft.uploadFormat, draft.title, draft.description, draft.hashtags, draft.privacyStatus]);

  const handleFormatChange = (next: 'short' | 'long') => {
    setUploadFormat(next);
    if (next === 'long') {
      setTitle((t) => t.replace(/\s*#shorts\b/gi, '').trim());
      setHashtagsText((h) =>
        h
          .split(/\s+/)
          .filter((tag) => tag && tag.toLowerCase() !== '#shorts')
          .join(' ')
      );
    } else {
      setTitle((t) => (/#shorts\b/i.test(t) ? t : `${t.slice(0, 88)} #Shorts`.trim()));
      setHashtagsText((h) => (/#shorts\b/i.test(h) ? h : `#Shorts ${h}`.trim()));
    }
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      await onSave(draft.id, {
        uploadFormat,
        title,
        description,
        hashtags: hashtagsText
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`)),
        privacyStatus: privacy,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!confirmApprove) return;
    setBusy(true);
    try {
      if (
        uploadFormat !== (draft.uploadFormat ?? 'short') ||
        title !== draft.title ||
        description !== draft.description ||
        privacy !== draft.privacyStatus
      ) {
        await onSave(draft.id, {
          uploadFormat,
          title,
          description,
          hashtags: hashtagsText
            .split(/\s+/)
            .filter(Boolean)
            .map((t) => (t.startsWith('#') ? t : `#${t}`)),
          privacyStatus: privacy,
        });
      }
      await onApprove(draft.id);
    } finally {
      setBusy(false);
    }
  };

  const copyAll = () => {
    const txt = `${title}\n\n${description}\n\n${hashtagsText}`;
    navigator.clipboard?.writeText(txt).catch(() => {});
  };

  return (
    <div className="glass-card rounded-2xl p-5 space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-white">
            {uploadFormat === 'long' ? 'YouTube Long Video Draft' : 'YouTube Shorts Draft'} ·{' '}
            <span
              className={
                draft.status === 'uploaded'
                  ? 'text-emerald-400'
                  : draft.status === 'failed'
                  ? 'text-red-400'
                  : 'text-amber-300'
              }
            >
              {draft.status.replace('_', ' ')}
            </span>
          </span>
          {draft.sourceLabel && (
            <span className="text-[11.5px] text-slate-400 truncate max-w-[260px]">
              ({draft.sourceLabel})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyAll}
            className="text-[12px] text-slate-300 hover:text-white flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" /> Copy Metadata
          </button>
          <button
            type="button"
            onClick={() => void onDelete(draft.id)}
            className="text-slate-500 hover:text-red-400 p-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <input
          type="text"
          value={title}
          maxLength={100}
          onChange={(e) => setTitle(e.target.value)}
          className="md:col-span-2 bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
        />
        <select
          value={uploadFormat}
          onChange={(e) => handleFormatChange(e.target.value as 'short' | 'long')}
          className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
        >
          <option value="short">YouTube Short (#Shorts)</option>
          <option value="long">Long Video (Standard)</option>
        </select>
        <select
          value={privacy}
          onChange={(e) => setPrivacy(e.target.value as 'private' | 'unlisted' | 'public')}
          className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
        >
          <option value="private">Private (Recommended)</option>
          <option value="unlisted">Unlisted</option>
          <option value="public">Public</option>
        </select>
      </div>

      <textarea
        rows={3}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl p-3 text-slate-200 text-[12.5px]"
      />
      <input
        type="text"
        value={hashtagsText}
        onChange={(e) => setHashtagsText(e.target.value)}
        placeholder={uploadFormat === 'long' ? '#GTA6 #Gameplay #HindiGaming' : '#Shorts #GTA6 #HindiGaming'}
        className="w-full bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-purple-300 text-[12.5px]"
      />

      {draft.errorMessage && (() => {
        const urlMatch = draft.errorMessage.match(/https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s]+/);
        const cleanText = urlMatch
          ? draft.errorMessage.replace(urlMatch[0], '').trim()
          : draft.errorMessage;
        return (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-200 leading-snug space-y-1.5">
            <p>{cleanText}</p>
            {urlMatch && (
              <a
                href={urlMatch[0]}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-amber-300 hover:text-amber-200 underline"
              >
                Enable YouTube Data API v3 in Google Cloud Console <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        );
      })()}
      {draft.youtubeUrl && (
        <a
          href={draft.youtubeUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-[12.5px] text-emerald-400 hover:underline"
        >
          <CheckCircle2 className="w-4 h-4" />{' '}
          {uploadFormat === 'long' ? 'View Uploaded Video' : 'View Uploaded Short'}{' '}
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}

      {draft.status !== 'uploaded' && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
          <label className="flex items-center gap-2 text-[12px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmApprove}
              onChange={(e) => setConfirmApprove(e.target.checked)}
              className="accent-purple-500"
            />
            I reviewed this edit and approve uploading to my YouTube channel
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-[12px]"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={busy || !confirmApprove}
              onClick={() => void handleApprove()}
              className="px-4 py-1.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-45 text-white text-[12.5px] font-medium flex items-center gap-1.5"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {uploadConfigured
                ? uploadFormat === 'long'
                  ? 'Approve & Upload Long Video'
                  : 'Approve & Upload Short'
                : 'Upload (Requires OAuth)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ExportedClipsView() {
  const {
    state,
    localExports,
    deleteExport,
    sendExportToTelegram,
    queueClipForYouTube,
    updateYouTubeDraft,
    approveYouTubeUpload,
    deleteYouTubeDraft,
    youtubeAccessToken,
    youtubeChannelTitle,
    youtubeAuthError,
    toast,
  } = useStudio();
  const [qrClip, setQrClip] = useState<ExportedClip | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [selectedLibraryMediaId, setSelectedLibraryMediaId] = useState('');
  const [libraryFormat, setLibraryFormat] = useState<'long' | 'short'>('long');
  const [queuingLibrary, setQueuingLibrary] = useState(false);

  const exportsList = [...localExports, ...(state?.exportedClips ?? [])];
  const libraryVideos = (state?.media ?? []).filter((m) => Boolean(m.storedFilename));
  const queue = state?.youtubeQueue ?? [];
  const telegramConfigured = Boolean(state?.integrations?.telegramConfigured);
  const uploadConfigured = Boolean(youtubeAccessToken || state?.integrations?.youtubeUploadConfigured);

  useEffect(() => {
    if (!selectedLibraryMediaId && libraryVideos[0]?.id) {
      setSelectedLibraryMediaId(libraryVideos[0].id);
    }
  }, [libraryVideos, selectedLibraryMediaId]);

  const handleShare = async (clip: ExportedClip) => {
    const url = `${window.location.origin}${clip.downloadUrl}?download=1`;
    if (navigator.share) {
      try {
        await navigator.share({ title: clip.title, text: 'Download edited video MP4', url });
        return;
      } catch {
        // Fallback to QR modal
      }
    }
    setQrClip(clip);
  };

  const handleTelegram = async (id: string) => {
    setSendingId(id);
    try {
      await sendExportToTelegram(id);
    } finally {
      setSendingId(null);
    }
  };

  const handleQueue = async (id: string, uploadFormat: 'short' | 'long') => {
    try {
      await queueClipForYouTube({
        exportedClipId: id,
        uploadFormat,
        privacyStatus: state?.settings.automation?.defaultPrivacy ?? 'private',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create YouTube draft.', 'error');
    }
  };

  const handleQueueLibraryVideo = async () => {
    if (!selectedLibraryMediaId) {
      toast('Select a video from your Media Library first.', 'error');
      return;
    }
    setQueuingLibrary(true);
    try {
      await queueClipForYouTube({
        mediaId: selectedLibraryMediaId,
        uploadFormat: libraryFormat,
        privacyStatus: state?.settings.automation?.defaultPrivacy ?? 'private',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to queue library video.', 'error');
    } finally {
      setQueuingLibrary(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[13.5px] text-slate-400">
          {exportsList.length} real MP4 clip(s) saved in server storage — download locally, send to
          your phone via QR/Telegram, or upload as a YouTube Short or Long Video.
        </div>
        <Link
          to="/editor"
          className="px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[13px] font-medium"
        >
          Open Clip Editor
        </Link>
      </div>

      {exportsList.length === 0 ? (
        <div className="glass-card rounded-2xl py-20 text-center space-y-3">
          <Film className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-[14px] text-slate-400">
            No exported MP4 clips yet. Enable Auto-Render in Clip Candidates, cut one in Clip
            Editor, or queue a full Long Video from your Media Library below.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {exportsList.map((clip) => (
            <div key={clip.id} className="glass-card rounded-2xl overflow-hidden flex flex-col">
              <div className="bg-black flex items-center justify-center">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={clip.downloadUrl}
                  className={
                    clip.aspectRatio === '9:16'
                      ? 'h-[340px] aspect-[9/16] bg-black'
                      : 'w-full aspect-video bg-black'
                  }
                />
              </div>
              <div className="p-4 space-y-3 flex-1 flex flex-col">
                <div>
                  <h3 className="font-semibold text-[14.5px] text-white truncate">{clip.title}</h3>
                  <div className="text-[12px] text-slate-400 num-tab mt-0.5">
                    {clip.width}×{clip.height} · {clip.aspectRatio} · {clip.durationSec}s ·{' '}
                    {formatBytes(clip.fileSizeBytes)}
                    {clip.isBrowserOnly && (
                      <span className="ml-1.5 text-emerald-300">
                        · {clip.filename.toLowerCase().endsWith('.mp4') ? 'Browser MP4' : 'Browser WebM'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-500 mt-0.5">
                    {formatTime(clip.startSec)}–{formatTime(clip.endSec)} ·{' '}
                    {relativeDate(clip.createdAt)}
                  </div>
                  {clip.telegramSentAt && (
                    <div className="text-[11.5px] text-emerald-400 mt-1">
                      Sent to phone (Telegram)
                    </div>
                  )}
                </div>

                {clip.isBrowserOnly ? (
                  <div className="grid grid-cols-2 gap-2 mt-auto pt-2 border-t border-white/[0.06]">
                    <a
                      href={clip.downloadUrl}
                      download={clip.filename}
                      className="py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[12px] font-medium flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Save{' '}
                      {clip.filename.toLowerCase().endsWith('.mp4') ? 'MP4' : 'Video'}
                    </a>
                    <button
                      type="button"
                      onClick={() => void deleteExport(clip.id)}
                      className="py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 text-[12px] flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>
                ) : (
                <>
                <div className="grid grid-cols-2 gap-2 mt-auto pt-2 border-t border-white/[0.06]">
                  <a
                    href={`${clip.downloadUrl}?download=1`}
                    download={clip.filename}
                    className="py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[12px] font-medium flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Save MP4
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleShare(clip)}
                    className="py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white text-[12px] flex items-center justify-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Send to Phone
                  </button>
                  <button
                    type="button"
                    disabled={sendingId === clip.id}
                    onClick={() => void handleTelegram(clip.id)}
                    title={
                      telegramConfigured
                        ? 'Push MP4 directly to Telegram'
                        : 'Configure TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID in API Connections'
                    }
                    className="col-span-2 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 text-[12px] flex items-center justify-center gap-1.5"
                  >
                    {sendingId === clip.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Telegram Push
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQueue(clip.id, 'short')}
                    className="py-2 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-200 text-[12px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" /> YouTube Short
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQueue(clip.id, 'long')}
                    className="py-2 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 text-[12px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" /> Long Video
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex gap-2 text-[11.5px] text-slate-400">
                    {clip.srtUrl && (
                      <a href={clip.srtUrl} className="hover:text-white">
                        SRT
                      </a>
                    )}
                    {clip.vttUrl && (
                      <a href={clip.vttUrl} className="hover:text-white">
                        VTT
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteExport(clip.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* YouTube Shorts & Long Video Approval Queue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-[var(--font-display)] font-semibold text-[16px] text-white">
              YouTube Upload &amp; Approval Queue ({queue.length})
            </h2>
            <p className="text-[12.5px] text-slate-400">
              {youtubeAccessToken
                ? `Signed in to YouTube${youtubeChannelTitle ? ` (${youtubeChannelTitle})` : ''}. Choose YouTube Short or Long Video, review metadata, and approve to upload.`
                : uploadConfigured
                ? 'Server YouTube token detected, or sign in with Google below for fresh channel authorization.'
                : 'Sign in with Google below to upload approved Shorts or Long Videos directly to your YouTube channel.'}
            </p>
          </div>
          <Link to="/connections" className="text-[12.5px] text-purple-300 hover:text-purple-200 whitespace-nowrap shrink-0">
            Configure Connections
          </Link>
        </div>

        {/* Google Sign-In Card for YouTube Uploads */}
        <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[13.5px] font-semibold text-white">
              YouTube Channel Authorization
            </div>
            <div className="text-[12px] text-slate-400">
              {youtubeAccessToken
                ? 'Your Google session is active in memory and ready for resumable Short & Long Video uploads.'
                : 'Connect your YouTube channel with Google Sign-In so uploads use a valid, non-expired token.'}
            </div>
          </div>
          <GoogleSignInButton label="Sign in with Google" />
        </div>

        {/* Queue Full Video directly from Media Library */}
        {libraryVideos.length > 0 && (
          <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center gap-3 text-[13px]">
            <div className="text-slate-200 font-medium whitespace-nowrap">
              Queue Full Video from Media Library:
            </div>
            <select
              value={selectedLibraryMediaId}
              onChange={(e) => setSelectedLibraryMediaId(e.target.value)}
              className="flex-1 min-w-[200px] bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              {libraryVideos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.filename} ({formatTime(m.durationSec)})
                </option>
              ))}
            </select>
            <select
              value={libraryFormat}
              onChange={(e) => setLibraryFormat(e.target.value as 'long' | 'short')}
              className="bg-[#08090D] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
            >
              <option value="long">Long Video (Standard)</option>
              <option value="short">YouTube Short (#Shorts)</option>
            </select>
            <button
              type="button"
              disabled={queuingLibrary || !selectedLibraryMediaId}
              onClick={() => void handleQueueLibraryVideo()}
              className="px-4 py-2 rounded-xl bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-[12.5px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {queuingLibrary ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Queue for YouTube
            </button>
          </div>
        )}

        {youtubeAuthError && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-[12.5px] text-amber-200">
            {youtubeAuthError}
          </div>
        )}

        {queue.length === 0 ? (
          <div className="glass-card rounded-xl p-6 text-[13px] text-slate-400">
            No YouTube uploads queued yet. Click <strong>YouTube Short</strong> or{' '}
            <strong>Long Video</strong> on any exported clip above, or pick a full video from your
            Media Library.
          </div>
        ) : (
          <div className="space-y-4">
            {queue.map((draft) => (
              <YouTubeDraftCard
                key={draft.id}
                draft={draft}
                uploadConfigured={uploadConfigured}
                onSave={updateYouTubeDraft}
                onApprove={approveYouTubeUpload}
                onDelete={deleteYouTubeDraft}
              />
            ))}
          </div>
        )}
      </section>

      {qrClip && <PhoneQrModal clip={qrClip} onClose={() => setQrClip(null)} />}
    </div>
  );
}
