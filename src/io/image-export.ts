import { downloadBlob, downloadTextFile, fileStamp } from './project-io';

const boardSvg = (): SVGSVGElement => {
  const svg = document.querySelector('#jxgbox svg');
  if (!(svg instanceof SVGSVGElement)) {
    throw new Error('không tìm thấy SVG của board');
  }
  return svg;
};

/** Serialize SVG root của board; bảo đảm xmlns + kích thước tường minh. */
const serializeSvg = (): string => {
  const src = boardSvg();
  const clone = src.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!clone.getAttribute('width')) clone.setAttribute('width', String(src.clientWidth));
  if (!clone.getAttribute('height')) clone.setAttribute('height', String(src.clientHeight));
  // foreignObject (artifact JSXGraph) khiến canvas bị tainted khi raster PNG
  clone.querySelectorAll('foreignObject').forEach((n) => n.remove());
  return new XMLSerializer().serializeToString(clone);
};

export const downloadSvgImage = (): void => {
  downloadTextFile(`hinh-hoc-${fileStamp()}.svg`, serializeSvg(), 'image/svg+xml');
};

/** Raster SVG lên canvas scale×nền trắng → tải PNG. */
export const downloadPngImage = async (scale = 2): Promise<void> => {
  const src = boardSvg();
  const w = Number(src.getAttribute('width')) || src.clientWidth;
  const h = Number(src.getAttribute('height')) || src.clientHeight;

  const svgBlob = new Blob([serializeSvg()], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không render được SVG'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D không khả dụng');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!blob) throw new Error('Không tạo được blob PNG');
    downloadBlob(blob, `hinh-hoc-${fileStamp()}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
};
