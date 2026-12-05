"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Instagram,
  Linkedin,
  MessageCircle,
  Share2,
} from "lucide-react";
import type { PublicFranchiseResult } from "@/lib/multiplayer/types";
import {
  generateSquadPoster,
  POSTER_DIMENSIONS,
  type PosterFormat,
} from "@/lib/poster-generator";

interface Props {
  result: PublicFranchiseResult;
  auctionId: string;
}

export function SquadShareControls({ result, auctionId }: Props) {
  const [format, setFormat] = useState<PosterFormat>("portrait");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const publicPath = `/results/${auctionId}/${result.franchise.shortName}`;
  const getPublicUrl = () =>
    typeof window !== "undefined" ? `${window.location.origin}${publicPath}` : publicPath;

  const shareText = `Our IPL 2027 squad is ready! Check out ${result.franchise.name} (${result.squadSize}/25 players, ${result.overseasCount}/8 overseas) from the IPL 2027 Auction Simulator.`;

  const triggerDownload = (dataUrl: string, filename: string) => {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadPoster = async (targetFormat: PosterFormat = format) => {
    setBusy(true);
    setNotice(null);
    try {
      const { dataUrl, filename } = await generateSquadPoster(result, auctionId, targetFormat);
      triggerDownload(dataUrl, filename);
      setNotice(`Downloaded ${POSTER_DIMENSIONS[targetFormat].aspectLabel} poster (${filename}).`);
    } catch {
      setNotice("Unable to generate poster in this browser.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    const url = getPublicUrl();
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setNotice("Public squad results link copied to clipboard.");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async (targetFormat: PosterFormat = format) => {
    const url = getPublicUrl();
    setBusy(true);
    setNotice(null);
    try {
      const { blob, dataUrl, filename } = await generateSquadPoster(
        result,
        auctionId,
        targetFormat
      );
      const file = new File([blob], filename, { type: "image/png" });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof nav.share === "function") {
        if (typeof nav.canShare === "function" && nav.canShare({ files: [file] })) {
          await nav.share({
            title: `OUR IPL 2027 SQUAD — ${result.franchise.name}`,
            text: shareText,
            url,
            files: [file],
          });
          return;
        }
        await nav.share({
          title: `OUR IPL 2027 SQUAD — ${result.franchise.name}`,
          text: shareText,
          url,
        });
        return;
      }
      triggerDownload(dataUrl, filename);
      setNotice("Native sharing unavailable here — downloaded squad poster instead.");
    } catch {
      // User cancelled share sheet or unsupported
    } finally {
      setBusy(false);
    }
  };

  const handleShareX = () => {
    const url = encodeURIComponent(getPublicUrl());
    const text = encodeURIComponent(
      `OUR IPL 2027 SQUAD — ${result.franchise.name} (${result.squadSize}/25 players)! Check out our auction results:`
    );
    window.open(`https://twitter.com/intent/tweet?text=${text}&url=${url}`, "_blank", "noopener,noreferrer");
  };

  const handleShareWhatsApp = () => {
    const url = getPublicUrl();
    const text = encodeURIComponent(
      `Our IPL 2027 squad is ready! Check out our auction results for ${result.franchise.name}: ${url}`
    );
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
  };

  const handleShareLinkedIn = () => {
    const url = encodeURIComponent(getPublicUrl());
    window.open(
      `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handleShareInstagram = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const { blob, dataUrl, filename } = await generateSquadPoster(
        result,
        auctionId,
        "portrait"
      );
      const file = new File([blob], filename, { type: "image/png" });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (
        typeof nav.share === "function" &&
        typeof nav.canShare === "function" &&
        nav.canShare({ files: [file] })
      ) {
        await nav.share({
          title: `OUR IPL 2027 SQUAD — ${result.franchise.name}`,
          text: shareText,
          files: [file],
        });
        return;
      }
      triggerDownload(dataUrl, filename);
      setNotice(
        "Direct Instagram posting is unavailable in desktop browsers — 1080×1350 Instagram poster downloaded!"
      );
    } catch {
      // Cancelled
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(POSTER_DIMENSIONS) as PosterFormat[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFormat(key)}
              className={`border px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                format === key
                  ? "border-amber-400/70 bg-amber-400/15 text-amber-300"
                  : "border-white/10 bg-[#060a14] text-slate-400 hover:text-white"
              }`}
            >
              {POSTER_DIMENSIONS[key].aspectLabel}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDownloadPoster(format)}
            className="inline-flex items-center gap-1.5 bg-amber-400 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download Squad Poster
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleNativeShare(format)}
            className="inline-flex items-center gap-1.5 border border-white/15 bg-[#060a14] px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400/50 disabled:opacity-50"
          >
            <Share2 className="h-3.5 w-3.5 text-sky-400" />
            Share Squad
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 border border-white/15 bg-[#060a14] px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400/50"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
            {copied ? "Copied" : "Copy Link"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Share to:
        </span>
        <button
          type="button"
          onClick={handleShareX}
          className="inline-flex items-center gap-1 border border-white/10 bg-[#060a14] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-white/30"
        >
          <ExternalLink className="h-3 w-3" />
          X
        </button>
        <button
          type="button"
          onClick={handleShareWhatsApp}
          className="inline-flex items-center gap-1 border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20"
        >
          <MessageCircle className="h-3 w-3" />
          WhatsApp
        </button>
        <button
          type="button"
          onClick={handleShareLinkedIn}
          className="inline-flex items-center gap-1 border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/20"
        >
          <Linkedin className="h-3 w-3" />
          LinkedIn
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleShareInstagram}
          className="inline-flex items-center gap-1 border border-pink-500/30 bg-pink-500/10 px-2.5 py-1 text-[11px] font-bold text-pink-300 hover:bg-pink-500/20 disabled:opacity-50"
        >
          <Instagram className="h-3 w-3" />
          Instagram
        </button>
      </div>

      {notice && (
        <div className="border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-[11px] font-medium text-sky-200">
          {notice}
        </div>
      )}
    </div>
  );
}
