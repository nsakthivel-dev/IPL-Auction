import { formatCr } from "./auction-engine";
import type { PublicFranchiseResult } from "./multiplayer/types";

export type PosterFormat = "portrait" | "square" | "landscape";

export const POSTER_DIMENSIONS: Record<
  PosterFormat,
  { width: number; height: number; label: string; aspectLabel: string }
> = {
  portrait: {
    width: 1080,
    height: 1350,
    label: "Instagram Portrait",
    aspectLabel: "1080 × 1350",
  },
  square: {
    width: 1080,
    height: 1080,
    label: "Square Social Post",
    aspectLabel: "1080 × 1080",
  },
  landscape: {
    width: 1200,
    height: 630,
    label: "Landscape Preview",
    aspectLabel: "1200 × 630",
  },
};

function loadImageSafe(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function shortRole(role: string): string {
  const r = role.toLowerCase();
  if (r.includes("wicket")) return "WK";
  if (r.includes("all")) return "AR";
  if (r.includes("bowl")) return "BOWL";
  return "BAT";
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function generateSquadPoster(
  result: PublicFranchiseResult,
  auctionId: string,
  format: PosterFormat = "portrait"
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
  const { width, height } = POSTER_DIMENSIONS[format];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const { franchise } = result;
  const primary = franchise.primaryColor || "#f59e0b";
  const secondary = franchise.secondaryColor || "#38bdf8";

  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#050914");
  bgGrad.addColorStop(0.55, "#0a1224");
  bgGrad.addColorStop(1, "#040710");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Team glow accent
  const glow = ctx.createRadialGradient(
    width * 0.85,
    height * 0.12,
    20,
    width * 0.85,
    height * 0.12,
    width * 0.55
  );
  glow.addColorStop(0, `${primary}36`);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Top & Bottom accent bars
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, width, 8);
  ctx.fillStyle = secondary;
  ctx.fillRect(0, height - 6, width, 6);

  const pad = format === "landscape" ? 36 : 48;
  const headerH = format === "landscape" ? 102 : 148;

  // Load franchise logo safely
  const logo = await loadImageSafe(franchise.logoPath);

  // Header Logo / Monogram
  const logoSize = format === "landscape" ? 72 : 96;
  const logoX = pad;
  const logoY = pad - 4;
  if (logo) {
    ctx.drawImage(logo, logoX, logoY, logoSize, logoSize);
  } else {
    drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 14);
    ctx.fillStyle = `${primary}33`;
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(logoSize * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(franchise.shortName, logoX + logoSize / 2, logoY + logoSize / 2);
  }

  // Header Titles
  const titleX = logoX + logoSize + 22;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = primary;
  ctx.font = `800 ${format === "landscape" ? 14 : 18}px system-ui, sans-serif`;
  ctx.fillText("OUR IPL 2027 SQUAD", titleX, logoY + 4);

  ctx.fillStyle = "#ffffff";
  ctx.font = `900 ${format === "landscape" ? 32 : 42}px system-ui, sans-serif`;
  ctx.fillText(franchise.name.toUpperCase(), titleX, logoY + (format === "landscape" ? 24 : 30));

  ctx.fillStyle = "#94a3b8";
  ctx.font = `600 ${format === "landscape" ? 13 : 16}px system-ui, sans-serif`;
  ctx.fillText(
    `IPL 2027 AUCTION SIMULATOR • ${franchise.shortName}`,
    titleX,
    logoY + (format === "landscape" ? 64 : 82)
  );

  // KPI Strip
  const kpiY = pad + headerH - 10;
  const kpiH = format === "landscape" ? 56 : 74;
  const kpiW = (width - pad * 2 - 36) / 4;
  const kpis = [
    { label: "SQUAD SIZE", value: `${result.squadSize}/25` },
    { label: "OVERSEAS", value: `${result.overseasCount}/8` },
    { label: "TOTAL SPENT", value: formatCr(result.purseSpentCr) },
    { label: "PURSE LEFT", value: formatCr(result.purseRemainingCr) },
  ];

  kpis.forEach((k, i) => {
    const x = pad + i * (kpiW + 12);
    drawRoundedRect(ctx, x, kpiY, kpiW, kpiH, 8);
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = `700 ${format === "landscape" ? 10 : 12}px system-ui, sans-serif`;
    ctx.fillText(k.label, x + 14, kpiY + (format === "landscape" ? 10 : 13));

    ctx.fillStyle = i === 3 ? "#fbbf24" : "#ffffff";
    ctx.font = `900 ${format === "landscape" ? 18 : 24}px system-ui, sans-serif`;
    ctx.fillText(k.value, x + 14, kpiY + (format === "landscape" ? 28 : 36));
  });

  // Combined complete roster: Purchased first, then Retained (never omitting any player)
  const roster = [
    ...result.purchased.map((p) => ({
      name: p.name,
      role: shortRole(p.role),
      nat: p.isOverseas ? `OS • ${p.nationality}` : "IND",
      price: formatCr(p.soldPriceCr),
      isNew: true,
    })),
    ...result.retained.map((r) => ({
      name: `${r.name}${r.isTraded ? " (T)" : ""}`,
      role: shortRole(r.role),
      nat: r.isOverseas ? `OS • ${r.nationality}` : "IND",
      price: formatCr(r.salaryCr),
      isNew: false,
    })),
  ];

  const footerH = format === "landscape" ? 36 : 48;
  const gridTop = kpiY + kpiH + (format === "landscape" ? 16 : 24);
  const gridBottom = height - pad / 2 - footerH;
  const availH = gridBottom - gridTop;

  const cols = format === "landscape" ? 3 : 2;
  const rows = Math.max(1, Math.ceil(roster.length / cols));
  const colGap = 14;
  const rowGap = format === "landscape" ? 6 : 8;
  const colW = (width - pad * 2 - colGap * (cols - 1)) / cols;
  const rowH = Math.min(
    format === "landscape" ? 36 : 46,
    Math.floor((availH - rowGap * (rows - 1)) / rows)
  );

  roster.forEach((p, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (colW + colGap);
    const y = gridTop + row * (rowH + rowGap);

    drawRoundedRect(ctx, x, y, colW, rowH, 6);
    ctx.fillStyle = p.isNew
      ? "rgba(16, 185, 129, 0.10)"
      : "rgba(255, 255, 255, 0.03)";
    ctx.fill();
    ctx.strokeStyle = p.isNew
      ? "rgba(16, 185, 129, 0.35)"
      : "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const textY = y + rowH / 2;
    ctx.textBaseline = "middle";

    // NEW / RET pill
    const badgeW = format === "landscape" ? 34 : 40;
    ctx.fillStyle = p.isNew ? "#10b981" : "#334155";
    drawRoundedRect(ctx, x + 8, textY - 9, badgeW, 18, 4);
    ctx.fill();
    ctx.fillStyle = p.isNew ? "#022c22" : "#cbd5e1";
    ctx.font = `800 10px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(p.isNew ? "BUY" : "RET", x + 8 + badgeW / 2, textY);

    // Player Name
    const nameX = x + 8 + badgeW + 10;
    const maxNameW = colW - (badgeW + 115);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${rowH < 34 ? 12 : 14}px system-ui, sans-serif`;
    let displayName = p.name;
    while (ctx.measureText(displayName).width > maxNameW && displayName.length > 4) {
      displayName = displayName.slice(0, -2) + "…";
    }
    ctx.fillText(displayName, nameX, textY);

    // Role + Price on right
    ctx.textAlign = "right";
    ctx.fillStyle = p.isNew ? "#34d399" : "#94a3b8";
    ctx.font = `800 ${rowH < 34 ? 11 : 13}px system-ui, sans-serif`;
    ctx.fillText(`${p.role} • ${p.price}`, x + colW - 10, textY);
  });

  // Footer
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#64748b";
  ctx.font = `700 ${format === "landscape" ? 11 : 13}px system-ui, sans-serif`;
  ctx.fillText(
    "IPL 2027 AUCTION SIMULATOR • OFFICIAL SQUAD POSTER",
    pad,
    height - footerH / 2 - 4
  );

  ctx.textAlign = "right";
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(
    `/results/${auctionId}/${franchise.shortName}`,
    width - pad,
    height - footerH / 2 - 4
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Poster export failed"))),
      "image/png",
      0.95
    );
  });

  return {
    blob,
    dataUrl: canvas.toDataURL("image/png"),
    filename: `IPL2027-${franchise.shortName}-${format}.png`,
  };
}
