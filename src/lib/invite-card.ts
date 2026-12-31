/**
 * The invite card, drawn in the browser on a canvas: the site's logo on a floodlit night stage, a line inviting a
 * friend, and either the member's QR code and invite code ("story", 1080×1350, to post as a picture) or a
 * call to sign up ("link", 1200×630, the picture link previews show). Text comes in the member's language
 * in the page's own fonts; pictures are same-origin (or CORS-enabled) so the canvas can be saved.
 */

export type InviteFormat = "story" | "link";

export interface InviteCardInput {
  format: InviteFormat;
  /** the logo ("" when staff uploaded none: the site's name is set in its place) and the two art pieces in the corners */
  logo: string;
  /** the site's name, set as a wordmark where there is no logo */
  brand?: string;
  art: { left: string; right: string };
  headline: string;
  sub: string;
  /** story: the address the QR code opens, the code under it, and the site's name at the foot */
  link?: string;
  code?: string;
  codeLabel?: string;
  site?: string;
  /** link: the button-like call to sign up */
  cta?: string;
  /** CSS font-family lists, as computed on the page */
  fonts: { display: string; sans: string };
}

const SIZE: Record<InviteFormat, [number, number]> = {
  story: [1080, 1350],
  link: [1200, 630],
};

const DEEP = "#040a1c";
const CREAM = "#fff4dc";
const MIST = "#d3dcef";
const INK = "#0a1936";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image ${src}`));
    img.src = src;
  });
}

/**
 * Words to break a line between, in any of the site's languages (Khmer, like Thai, has no spaces). Without
 * Intl.Segmenter, each piece runs up to and takes one space. (Not a split on a lookbehind: Safari before 16.4 cannot
 * read one, and refuses the whole script file it sits in.)
 */
export function words(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter })
    .Segmenter;
  if (!Segmenter) return text.match(/\S*\s|\S+/g) ?? [];
  return [
    ...new Segmenter(undefined, { granularity: "word" }).segment(text),
  ].map((s) => s.segment);
}

/** The text in lines no wider than `max` (a "\n" breaks one where it stands), at most `limit` of them. */
function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  max: number,
  limit: number,
): string[] {
  const lines: string[] = [];
  for (const part of text.split("\n")) {
    let line = "";
    for (const word of words(part)) {
      const next = line + word;
      if (line && ctx.measureText(next.trimEnd()).width > max) {
        lines.push(line.trim());
        line = word.trimStart();
      } else line = next;
    }
    if (line.trim()) lines.push(line.trim());
  }
  if (lines.length <= limit) return lines;
  return [...lines.slice(0, limit - 1), lines.slice(limit - 1).join(" ")];
}

/** Font size that keeps `text` within `max`, from `size` down. */
function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  family: string,
  max: number,
) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > 16 && ctx.measureText(text).width > max) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  // Safari before 16 has no roundRect: the same outline from four corner arcs
  const c = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + c, y);
  ctx.arcTo(x + w, y, x + w, y + h, c);
  ctx.arcTo(x + w, y + h, x, y + h, c);
  ctx.arcTo(x, y + h, x, y, c);
  ctx.arcTo(x, y, x + w, y, c);
  ctx.closePath();
}

/** Night stage: a floodlit navy centre, pale light rays fanning out from it, dark edges, and a thin gold frame. */
function stage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
) {
  const reach = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
  glow.addColorStop(0, "#2452b8");
  glow.addColorStop(0.45, "#0e2257");
  glow.addColorStop(1, DEEP);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "rgba(190, 215, 255, 0.07)";
  const rays = 32;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const b = a + Math.PI / rays;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
    ctx.lineTo(Math.cos(b) * reach, Math.sin(b) * reach);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const shade = ctx.createRadialGradient(cx, cy, reach * 0.35, cx, cy, reach);
  shade.addColorStop(0, "rgba(4, 10, 28, 0)");
  shade.addColorStop(1, "rgba(4, 10, 28, 0.75)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  const inset = Math.round(Math.min(w, h) * 0.03);
  roundRect(ctx, inset, inset, w - inset * 2, h - inset * 2, inset * 1.4);
  ctx.strokeStyle = "rgba(240, 190, 90, 0.75)";
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Gold lettering with a dark rim and a soft drop, like the site's titles. */
function goldText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
) {
  const gold = ctx.createLinearGradient(0, y - size, 0, y + size * 0.15);
  gold.addColorStop(0, "#fff3b0");
  gold.addColorStop(0.5, "#ffc93c");
  gold.addColorStop(1, "#d88a12");
  ctx.save();
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(2, 6, 20, 0.7)";
  ctx.shadowBlur = size * 0.25;
  ctx.shadowOffsetY = size * 0.08;
  ctx.strokeStyle = "#0a1638";
  ctx.lineWidth = Math.max(4, size * 0.12);
  ctx.strokeText(text, x, y);
  ctx.shadowColor = "transparent";
  ctx.fillStyle = gold;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function plainText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
) {
  ctx.save();
  ctx.shadowColor = "rgba(2, 6, 20, 0.65)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** A picture fitted inside a box (kept in proportion), with the art set's drop shadow. */
function place(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  shadow = true,
) {
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.save();
  if (shadow) {
    ctx.shadowColor = "rgba(2, 6, 20, 0.6)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
  }
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

/** Everything the card writes, in the faces it writes them in, ready before drawing (fonts may load on demand). */
async function fontsReady(input: InviteCardInput) {
  const display = [input.headline, input.code ?? "", input.cta ?? ""].join(" ");
  const sans = [input.sub, input.codeLabel ?? "", input.site ?? ""].join(" ");
  await Promise.all([
    document.fonts.load(`700 64px ${input.fonts.display}`, display),
    document.fonts.load(`500 36px ${input.fonts.sans}`, sans),
  ]).catch(() => undefined);
}

export async function drawInviteCard(
  input: InviteCardInput,
): Promise<HTMLCanvasElement> {
  const [w, h] = SIZE[input.format];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const [logo, left, right] = await Promise.all([
    input.logo ? loadImage(input.logo) : Promise.resolve(null),
    loadImage(input.art.left),
    loadImage(input.art.right),
    fontsReady(input),
  ]);
  ctx.textBaseline = "alphabetic";
  const { display, sans } = input.fonts;
  /** The logo in its box, or the site's name set in gold across it. */
  const mark = (x: number, y: number, bw: number, bh: number) => {
    if (logo) return place(ctx, logo, x, y, bw, bh);
    const name = (input.brand ?? "").toUpperCase();
    if (!name) return;
    ctx.save();
    ctx.textAlign = "center";
    const size = fit(ctx, name, 800, Math.round(bh * 0.8), display, bw);
    goldText(ctx, name, x + bw / 2, y + bh / 2 + size * 0.36, size);
    ctx.restore();
  };

  if (input.format === "story") {
    // The wordmark is wide: it spans the card, under the floodlights
    stage(ctx, w, h, w / 2, 300);
    mark(60, 215, 960, 170);
    ctx.textAlign = "center";

    const headSize = fit(ctx, input.headline, 700, 92, display, 940);
    goldText(ctx, input.headline, w / 2, 492, headSize);

    ctx.font = `500 38px ${sans}`;
    const subLines = wrap(ctx, input.sub, 900, 2);
    subLines.forEach((line, i) => {
      fit(ctx, line, 500, 38, sans, 920);
      plainText(ctx, line, w / 2, 556 + i * 50, CREAM);
    });

    // The QR code on a white card, so every camera reads it.
    const panel = 452;
    const top = 556 + subLines.length * 50 + 6;
    const px = (w - panel) / 2;
    ctx.save();
    ctx.shadowColor = "rgba(2, 6, 20, 0.55)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    roundRect(ctx, px, top, panel, panel, 36);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
    roundRect(ctx, px, top, panel, panel, 36);
    ctx.strokeStyle = "#f0be5a";
    ctx.lineWidth = 6;
    ctx.stroke();
    if (input.link) {
      const QR = await import("qrcode");
      const qr = document.createElement("canvas");
      await QR.toCanvas(qr, input.link, {
        errorCorrectionLevel: "M",
        margin: 0,
        width: panel - 64,
        color: { dark: "#06102a", light: "#ffffff" },
      });
      ctx.drawImage(qr, px + 32, top + 32, panel - 64, panel - 64);
    }

    const below = top + panel;
    if (input.codeLabel) {
      ctx.font = `500 32px ${sans}`;
      plainText(ctx, input.codeLabel, w / 2, below + 58, MIST);
    }
    if (input.code) {
      ctx.font = `700 64px ${display}`;
      ctx.letterSpacing = "6px";
      goldText(ctx, input.code, w / 2, below + 128, 64);
      ctx.letterSpacing = "0px";
    }
    if (input.site) {
      fit(ctx, input.site, 500, 30, sans, 560);
      plainText(ctx, input.site, w / 2, h - 52, MIST);
    }
    place(ctx, left, -24, h - 300, 290, 290);
    place(ctx, right, w - 266, h - 290, 290, 290);
    return canvas;
  }

  // link: the logo on the left, the invitation and a sign-up button on the right
  stage(ctx, w, h, 330, 300);
  mark(36, 150, 600, 256);
  place(ctx, right, w - 250, h - 236, 240, 240);
  ctx.textAlign = "left";
  const x = 668;
  const max = 480;
  ctx.font = `700 68px ${display}`;
  const headLines = wrap(ctx, input.headline, max, 2);
  let y = headLines.length > 1 ? 168 : 214;
  for (const line of headLines) {
    const size = fit(ctx, line, 700, 68, display, max);
    goldText(ctx, line, x, y, size);
    y += 84;
  }
  ctx.font = `500 32px ${sans}`;
  for (const line of wrap(ctx, input.sub, max - 20, 3)) {
    plainText(ctx, line, x, y + 4, CREAM);
    y += 44;
  }
  if (input.cta) {
    ctx.font = `700 38px ${display}`;
    const label = `${input.cta}  ›`;
    const bw = ctx.measureText(label).width + 72;
    const by = y + 26;
    ctx.save();
    ctx.shadowColor = "rgba(2, 6, 20, 0.6)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    roundRect(ctx, x, by, bw, 76, 38);
    const fill = ctx.createLinearGradient(0, by, 0, by + 76);
    fill.addColorStop(0, "#ffe07a");
    fill.addColorStop(1, "#f0a91c");
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = INK;
    ctx.fillText(label, x + 36, by + 51);
  }
  place(ctx, left, -30, h - 220, 220, 220);
  return canvas;
}

/** The fonts the page draws its titles and its text in, as the canvas needs them. */
export function pageFonts(): { display: string; sans: string } {
  const probe = document.createElement("span");
  probe.className = "font-display";
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  document.body.append(probe);
  const display = getComputedStyle(probe).fontFamily;
  probe.remove();
  return { display, sans: getComputedStyle(document.body).fontFamily };
}

export const cardBlob = (
  canvas: HTMLCanvasElement,
  type: "image/png" | "image/jpeg" = "image/png",
) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob"))),
      type,
      0.9,
    ),
  );
