import { Download, ExternalLink, Film, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ExportedClip } from '../types';
import { formatBytes } from '../utils/media';

interface RenderedVideoPreviewCardProps {
  clip: ExportedClip;
  hasAudio?: boolean;
  note?: string;
  onDismiss?: () => void;
}

export function RenderedVideoPreviewCard({
  clip,
  hasAudio,
  note,
  onDismiss,
}: RenderedVideoPreviewCardProps) {
  const isMp4 = (clip.mimeType || '').includes('mp4') || clip.filename.toLowerCase().endsWith('.mp4');
  const formatLabel = isMp4 ? 'MP4' : 'WebM';
  const downloadHref = clip.isBrowserOnly ? clip.downloadUrl : `${clip.downloadUrl}?download=1`;

  return (
    <div className="glass-card rounded-2xl p-4 sm:p-5 border border-emerald-500/30 bg-emerald-500/[0.04] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-white font-semibold text-[15px]">
            <Film className="w-4 h-4 text-emerald-400" />
            <span>{clip.title}</span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {formatLabel}
            </span>
          </div>
          <div className="text-[12px] text-slate-400 num-tab">
            {clip.width}×{clip.height} · {clip.aspectRatio} · {clip.durationSec}s ·{' '}
            {formatBytes(clip.fileSizeBytes)}
            {typeof hasAudio === 'boolean' ? (hasAudio ? ' · Audio included' : ' · No audio track') : ''}
          </div>
          {note && <p className="text-[12px] text-slate-300">{note}</p>}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss video preview"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="rounded-xl overflow-hidden bg-black flex items-center justify-center border border-white/[0.08]">
        <video
          key={clip.downloadUrl}
          controls
          playsInline
          preload="metadata"
          src={clip.downloadUrl}
          className={
            clip.aspectRatio === '9:16'
              ? 'max-h-[460px] aspect-[9/16] bg-black'
              : 'w-full max-h-[460px] aspect-video bg-black'
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <a
          href={downloadHref}
          download={clip.filename}
          className="px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[13px] font-medium flex items-center gap-2"
        >
          <Download className="w-4 h-4" />
          Download {formatLabel}
        </a>
        <Link
          to="/exports"
          className="px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-slate-100 text-[13px] font-medium flex items-center gap-2"
        >
          <ExternalLink className="w-4 h-4" />
          Open Exported Clips
        </Link>
      </div>
    </div>
  );
}
