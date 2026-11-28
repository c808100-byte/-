import React, { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import {
  Download,
  FileText,
  Maximize2,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLedger } from '../store/useLedgerStore';
import { InvoiceTemplateId } from '../types';
import {
  canShareFilePayload,
  downloadToDownloadsFolder,
  getDownloadsFolderHint,
  saveViaMobileChooser,
  tryNativeFolderSave,
} from '../utils/fileSave';

export interface PdfColumn {
  key: string;
  label: string;
  align?: 'start' | 'end' | 'center';
  isNumeric?: boolean;
}

export interface PdfRow {
  cells: Record<string, string>;
  tone?: 'positive' | 'negative' | 'neutral' | 'accent';
}

export interface PdfSummaryItem {
  label: string;
  value: string;
  tone?: 'positive' | 'negative' | 'neutral';
}

export interface PdfReportData {
  title: string;
  subtitle?: string;
  fileName: string;
  shopName: string;
  ownerName?: string;
  companyPhone?: string;
  generatedDate: string;
  summary?: PdfSummaryItem[];
  columns: PdfColumn[];
  rows: PdfRow[];
  footerNote?: string;
}

interface PdfPreviewModalProps {
  data: PdfReportData | null;
  onClose: () => void;
  overrideTemplate?: InvoiceTemplateId;
  overrideLogo?: string;
  overrideFooter?: string;
}

const TEMPLATE_LABELS: Record<InvoiceTemplateId, string> = {
  classic: 'الكلاسيكي',
  minimal: 'العصري البسيط',
  executive: 'الرسمي المزدوج',
};

// Standard A4 portrait dimensions at 96 DPI (210mm x 297mm)
const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  data,
  onClose,
  overrideTemplate,
  overrideLogo,
  overrideFooter,
}) => {
  const { state, businessLogo, showToast } = useLedger();
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const [downloading, setDownloading] = useState(false);
  const [fitScale, setFitScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(A4_HEIGHT_PX);
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual' | 'custom'>('fit');
  const [customZoom, setCustomZoom] = useState(1);
  const [pendingPdfSave, setPendingPdfSave] = useState<{
    blob: Blob;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    setPendingPdfSave(null);
    if (!data) return;
    setZoomMode('fit');
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const container = scrollAreaRef.current;
    if (!container) return;

    const updateFitScale = () => {
      const style = window.getComputedStyle(container);
      const padLeft = parseFloat(style.paddingLeft || '0') || 0;
      const padRight = parseFloat(style.paddingRight || '0') || 0;
      const available = Math.max(240, container.clientWidth - padLeft - padRight);
      const next = Math.min(1, Math.max(0.32, available / A4_WIDTH_PX));
      setFitScale(next);
    };

    updateFitScale();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateFitScale);
      ro.observe(container);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateFitScale);
    return () => window.removeEventListener('resize', updateFitScale);
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const sheet = sheetRef.current;
    if (!sheet) return;

    const updateHeight = () => {
      const measured = Math.max(A4_HEIGHT_PX, sheet.scrollHeight || sheet.offsetHeight);
      setSheetHeight(measured);
    };

    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(sheet);
      return () => ro.disconnect();
    }
  }, [data, overrideTemplate, overrideLogo, overrideFooter]);

  if (!data) return null;

  const activeScale =
    zoomMode === 'fit' ? fitScale : zoomMode === 'actual' ? 1 : customZoom;

  const adjustZoom = (delta: number) => {
    const base = zoomMode === 'custom' ? customZoom : activeScale;
    const next = Math.min(1.5, Math.max(0.32, Number((base + delta).toFixed(2))));
    setCustomZoom(next);
    setZoomMode('custom');
  };

  const template: InvoiceTemplateId =
    overrideTemplate ?? state.settings.invoiceTemplate ?? 'classic';
  const activeLogo =
    overrideLogo !== undefined ? overrideLogo : businessLogo;
  const customFooter = (
    overrideFooter !== undefined
      ? overrideFooter
      : state.settings.invoiceFooter || ''
  ).trim();
  const combinedFooter = [data.footerNote, customFooter].filter(Boolean).join(' · ');
  const accentHex = /^#[0-9a-fA-F]{3,8}$/.test(state.settings.accentColor || '')
    ? state.settings.accentColor
    : '#d9c39e';

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || downloading) return;
    setDownloading(true);

    let offscreenHost: HTMLDivElement | null = null;
    try {
      offscreenHost = document.createElement('div');
      offscreenHost.style.position = 'fixed';
      offscreenHost.style.left = '-99999px';
      offscreenHost.style.top = '0';
      offscreenHost.style.width = `${A4_WIDTH_PX}px`;
      offscreenHost.style.backgroundColor = '#ffffff';
      offscreenHost.style.zIndex = '-1';
      offscreenHost.style.pointerEvents = 'none';
      offscreenHost.setAttribute('dir', 'rtl');

      const clone = sheetRef.current.cloneNode(true) as HTMLDivElement;
      clone.style.position = 'static';
      clone.style.transform = 'none';
      clone.style.width = `${A4_WIDTH_PX}px`;
      clone.style.minHeight = `${A4_HEIGHT_PX}px`;
      clone.style.borderRadius = '0';
      clone.style.boxShadow = 'none';
      clone.style.margin = '0';

      clone
        .querySelectorAll('[data-pdf-ignore="true"]')
        .forEach((el) => el.remove());

      offscreenHost.appendChild(clone);
      document.body.appendChild(offscreenHost);

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const renderScale = 2;
      const hostRect = clone.getBoundingClientRect();
      const rowBottomsPx: number[] = [];
      clone.querySelectorAll('[data-pdf-row="true"]').forEach((rowEl) => {
        const rect = rowEl.getBoundingClientRect();
        const bottom = (rect.bottom - hostRect.top) * renderScale;
        if (bottom > 0) rowBottomsPx.push(Math.floor(bottom));
      });

      const canvas = await html2canvas(clone, {
        scale: renderScale,
        width: A4_WIDTH_PX,
        windowWidth: A4_WIDTH_PX,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const printableWidth = pageWidth - margin * 2;
      const printableHeight = pageHeight - margin * 2;

      const pxPerMm = canvas.width / printableWidth;
      const maxSlicePx = Math.floor(printableHeight * pxPerMm);

      let cursorY = 0;
      let pageIndex = 0;

      while (cursorY < canvas.height - 2) {
        let cutY = Math.min(canvas.height, cursorY + maxSlicePx);

        if (cutY < canvas.height) {
          const minPreferredCut = cursorY + Math.floor(maxSlicePx * 0.45);
          const candidateRowBottom = rowBottomsPx
            .filter((b) => b > minPreferredCut && b <= cutY)
            .pop();
          if (candidateRowBottom) {
            cutY = candidateRowBottom;
          }
        }

        const sliceHeightPx = Math.max(1, cutY - cursorY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeightPx;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            cursorY,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            canvas.width,
            sliceHeightPx
          );
        }

        const sliceImg = sliceCanvas.toDataURL('image/png', 1.0);
        const sliceHeightMm = sliceHeightPx / pxPerMm;

        if (pageIndex > 0) {
          pdf.addPage();
        }
        pdf.addImage(
          sliceImg,
          'PNG',
          margin,
          margin,
          printableWidth,
          sliceHeightMm
        );

        cursorY = cutY;
        pageIndex += 1;
      }

      const safeFileName =
        data.fileName.replace(/[^\w\u0600-\u06FF-]+/g, '_') || 'statement';
      const suggestedName = `${safeFileName}.pdf`;
      const pdfBlob = pdf.output('blob');

      const nativeResult = await tryNativeFolderSave(
        pdfBlob,
        suggestedName,
        'ملف PDF بمقاس A4',
        { 'application/pdf': ['.pdf'] }
      );
      if (nativeResult === 'saved') {
        showToast('تم حفظ ملف PDF في المجلد المحدد');
        return;
      }
      if (nativeResult === 'cancelled') {
        return;
      }

      setPendingPdfSave({ blob: pdfBlob, fileName: suggestedName });
    } catch {
      showToast('تعذر تحميل PDF، يمكنك استخدام زر الطباعة لحفظه كـ PDF');
    } finally {
      if (offscreenHost && offscreenHost.parentNode) {
        offscreenHost.parentNode.removeChild(offscreenHost);
      }
      setDownloading(false);
    }
  };

  const normalizePdfName = (raw: string) => {
    const clean = raw.trim() || 'statement.pdf';
    return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
  };

  const confirmPendingPdfSave = () => {
    if (!pendingPdfSave) return;
    const finalName = normalizePdfName(pendingPdfSave.fileName);
    downloadToDownloadsFolder(pendingPdfSave.blob, finalName);
    setPendingPdfSave(null);
    showToast(`تم حفظ PDF في مجلد التنزيلات (Downloads) باسم: ${finalName}`);
  };

  const confirmMobileFolderPdfSave = async () => {
    if (!pendingPdfSave) return;
    const finalName = normalizePdfName(pendingPdfSave.fileName);
    const res = await saveViaMobileChooser(
      pendingPdfSave.blob,
      finalName,
      'application/pdf',
      finalName
    );
    if (res === 'shared') {
      setPendingPdfSave(null);
      showToast(`تم حفظ ملف PDF (${finalName}) في المجلد الذي اخترته`);
    } else if (res === 'unsupported') {
      showToast('اختر الحفظ في مجلد التنزيلات أدناه');
    }
  };

  const renderLogoBox = (size: number, darkBg: boolean) => {
    if (!activeLogo) return null;
    return (
      <div
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '14px',
          backgroundColor: '#ffffff',
          border: darkBg ? `2px solid ${accentHex}` : '1.5px solid #e5dfd3',
          padding: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden',
        }}
      >
        <img
          src={activeLogo}
          alt={data.shopName}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </div>
    );
  };

  const renderHeader = () => {
    if (template === 'minimal') {
      return (
        <div
          style={{
            backgroundColor: '#ffffff',
            color: '#162a28',
            borderTop: `6px solid ${accentHex === '#d9c39e' ? '#162a28' : accentHex}`,
            borderBottom: '1.5px solid #e5dfd3',
            padding: '20px 26px 16px',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {renderLogoBox(58, false)}
              <div>
                <div
                  style={{
                    color: '#162a28',
                    fontSize: '21px',
                    fontWeight: 800,
                    lineHeight: 1.25,
                  }}
                >
                  {data.shopName}
                </div>
                {data.ownerName && (
                  <div
                    style={{
                      color: '#6c757d',
                      fontSize: '12.5px',
                      marginTop: '2px',
                      fontWeight: 600,
                    }}
                  >
                    إدارة: {data.ownerName}
                  </div>
                )}
                {data.companyPhone && (
                  <div
                    dir="ltr"
                    style={{
                      color: '#6c757d',
                      fontSize: '12px',
                      marginTop: '2px',
                      textAlign: 'right',
                    }}
                  >
                    {data.companyPhone}
                  </div>
                )}
              </div>
            </div>

            <div style={{ textAlign: 'left', flexShrink: 0 }}>
              <div
                style={{
                  border: '1.5px solid #162a28',
                  backgroundColor: '#f9f7f2',
                  color: '#162a28',
                  borderRadius: '10px',
                  padding: '6px 14px',
                  fontSize: '13px',
                  fontWeight: 800,
                }}
              >
                {data.title}
              </div>
              <div
                style={{
                  color: '#6c757d',
                  fontSize: '11.5px',
                  marginTop: '6px',
                  fontWeight: 600,
                }}
              >
                تاريخ الإصدار: {data.generatedDate}
              </div>
            </div>
          </div>

          {data.subtitle && (
            <div
              style={{
                marginTop: '12px',
                padding: '7px 12px',
                borderRadius: '8px',
                backgroundColor: '#f5f2eb',
                color: '#162a28',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              {data.subtitle}
            </div>
          )}
        </div>
      );
    }

    if (template === 'executive') {
      return (
        <div
          style={{
            backgroundColor: '#faf8f4',
            color: '#162a28',
            borderBottom: `3px solid ${accentHex}`,
          }}
        >
          <div
            style={{
              height: '8px',
              backgroundColor: '#162a28',
            }}
          />
          <div style={{ padding: '18px 26px' }}>
            <div className="flex items-stretch justify-between gap-4">
              <div
                className="flex items-center gap-3.5 flex-1"
                style={{
                  backgroundColor: '#ffffff',
                  border: `1.5px solid ${accentHex}`,
                  borderRadius: '14px',
                  padding: '12px 14px',
                }}
              >
                {renderLogoBox(64, false)}
                <div>
                  <div
                    style={{
                      color: '#162a28',
                      fontSize: '20px',
                      fontWeight: 800,
                      lineHeight: 1.25,
                    }}
                  >
                    {data.shopName}
                  </div>
                  {data.ownerName && (
                    <div
                      style={{
                        color: '#52605d',
                        fontSize: '12.5px',
                        marginTop: '2px',
                        fontWeight: 700,
                      }}
                    >
                      إدارة: {data.ownerName}
                    </div>
                  )}
                  {data.companyPhone && (
                    <div
                      dir="ltr"
                      style={{
                        color: '#8a6830',
                        fontSize: '12px',
                        marginTop: '2px',
                        textAlign: 'right',
                        fontWeight: 700,
                      }}
                    >
                      {data.companyPhone}
                    </div>
                  )}
                </div>
              </div>

              <div
                style={{
                  backgroundColor: '#162a28',
                  color: '#ffffff',
                  borderRadius: '14px',
                  padding: '12px 16px',
                  minWidth: '230px',
                  maxWidth: '300px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    color: '#d9c39e',
                    fontSize: '14px',
                    fontWeight: 800,
                  }}
                >
                  {data.title}
                </div>
                <div
                  style={{
                    color: '#e5e7eb',
                    fontSize: '11.5px',
                    marginTop: '4px',
                  }}
                >
                  تاريخ الإصدار: {data.generatedDate}
                </div>
                {data.subtitle && (
                  <div
                    style={{
                      marginTop: '6px',
                      paddingTop: '6px',
                      borderTop: '1px solid rgba(217,195,158,0.25)',
                      color: '#f5f2eb',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    {data.subtitle}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Default: 'classic'
    return (
      <div
        style={{
          backgroundColor: '#162a28',
          color: '#ffffff',
          borderBottom: `4px solid ${accentHex}`,
          padding: '20px 26px',
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {renderLogoBox(60, true)}
            <div>
              <div
                style={{
                  color: '#d9c39e',
                  fontSize: '20px',
                  fontWeight: 800,
                  lineHeight: 1.3,
                }}
              >
                {data.shopName}
              </div>
              {data.ownerName && (
                <div
                  style={{
                    color: '#e5e7eb',
                    fontSize: '12.5px',
                    marginTop: '2px',
                  }}
                >
                  إدارة: {data.ownerName}
                </div>
              )}
              {data.companyPhone && (
                <div
                  dir="ltr"
                  style={{
                    color: '#d9c39e',
                    fontSize: '12px',
                    marginTop: '2px',
                    textAlign: 'right',
                  }}
                >
                  {data.companyPhone}
                </div>
              )}
            </div>
          </div>

          <div style={{ textAlign: 'left', flexShrink: 0 }}>
            <div
              style={{
                backgroundColor: 'rgba(217,195,158,0.16)',
                border: '1px solid rgba(217,195,158,0.4)',
                color: '#f5f2eb',
                borderRadius: '10px',
                padding: '6px 12px',
                fontSize: '13px',
                fontWeight: 800,
              }}
            >
              {data.title}
            </div>
            <div
              style={{
                color: '#cbd5e1',
                fontSize: '11.5px',
                marginTop: '6px',
              }}
            >
              تاريخ الإصدار: {data.generatedDate}
            </div>
          </div>
        </div>

        {data.subtitle && (
          <div
            style={{
              marginTop: '12px',
              paddingTop: '10px',
              borderTop: '1px solid rgba(255,255,255,0.14)',
              color: '#f5f2eb',
              fontSize: '13.5px',
              fontWeight: 700,
            }}
          >
            {data.subtitle}
          </div>
        )}
      </div>
    );
  };

  const theadBg =
    template === 'minimal'
      ? '#f4f1ea'
      : template === 'executive'
        ? '#1e3a37'
        : '#162a28';
  const theadColor = template === 'minimal' ? '#162a28' : '#d9c39e';
  const theadBorder =
    template === 'minimal' ? '2px solid #162a28' : `2px solid ${accentHex}`;

  const isDenseTable = data.columns.length >= 7;
  const pageCount = Math.max(1, Math.ceil(sheetHeight / A4_HEIGHT_PX));
  const pageBreakPositions = Array.from(
    { length: Math.max(0, pageCount - 1) },
    (_, i) => (i + 1) * A4_HEIGHT_PX
  );

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 pdf-modal-root"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة الكشف بمقاس A4"
    >
      <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-4xl max-h-[92vh] rounded-[24px] overflow-hidden border-2 border-[#d9c39e]/70 shadow-2xl flex flex-col relative pdf-modal-box">
        {/* Top Bar */}
        <div className="bg-[#162a28] border-b-2 border-[#d9c39e] text-white px-3 sm:px-4 py-2.5 shrink-0 no-print">
        <div className="max-w-4xl mx-auto space-y-2">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-5 h-5 text-[#d9c39e] shrink-0" />
              <h2 className="m-0 text-[15px] sm:text-[16px] font-extrabold text-[#d9c39e] truncate">
                معاينة الكشف · {data.title}
              </h2>
              <span className="px-2 py-0.5 rounded-lg bg-[#d9c39e]/20 border border-[#d9c39e]/40 text-[11px] font-extrabold text-[#d9c39e] shrink-0">
                A4
              </span>
              <span className="hidden md:inline-block px-2 py-0.5 rounded-lg bg-white/10 text-[11px] font-bold text-[#e5e7eb] shrink-0">
                قالب: {TEMPLATE_LABELS[template]}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المعاينة"
              className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Responsive A4 View Controls */}
          <div className="flex items-center justify-between gap-2 flex-wrap text-[11.5px]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoomMode('fit')}
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition-colors ${
                  zoomMode === 'fit'
                    ? 'bg-[#d9c39e] text-[#162a28]'
                    : 'bg-white/10 text-white/85'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                ملاءمة الشاشة
              </button>
              <button
                type="button"
                onClick={() => setZoomMode('actual')}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                  zoomMode === 'actual'
                    ? 'bg-[#d9c39e] text-[#162a28]'
                    : 'bg-white/10 text-white/85'
                }`}
              >
                حجم A4 كامل 100%
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-white/75 font-semibold hidden sm:inline">
                {pageCount > 1 ? `${pageCount} صفحات A4` : 'صفحة A4 واحدة'}
              </span>
              <div className="flex items-center gap-1 bg-white/10 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.1)}
                  aria-label="تصغير المعاينة"
                  className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-white/15"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 font-extrabold tabular-nums min-w-[44px] text-center">
                  {Math.round(activeScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.1)}
                  aria-label="تكبير المعاينة"
                  className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-white/15"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Paper Viewport */}
      <div
        ref={scrollAreaRef}
        className="flex-1 overflow-auto bg-[#e6e1d6] dark:bg-[#11141a] p-3 sm:p-6 pdf-scroll-area"
      >
        <div
          dir="ltr"
          className="pdf-scale-frame"
          style={{
            position: 'relative',
            width: `${Math.round(A4_WIDTH_PX * activeScale)}px`,
            height: `${Math.round(sheetHeight * activeScale)}px`,
            marginInline: 'auto',
          }}
        >
          <div
            ref={sheetRef}
            dir="rtl"
            className="pdf-print-sheet bg-white text-[#162a28] rounded-xl shadow-lg overflow-hidden"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${A4_WIDTH_PX}px`,
              minHeight: `${A4_HEIGHT_PX}px`,
              transformOrigin: 'top left',
              transform: `scale(${activeScale})`,
              backgroundColor: '#ffffff',
              color: '#162a28',
              fontFamily: "'Tajawal', 'Segoe UI', Tahoma, sans-serif",
              border:
                template === 'executive'
                  ? '2px solid #d9c39e'
                  : '1px solid #dcd5c7',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {renderHeader()}

            {/* Summary Strip */}
            {data.summary && data.summary.length > 0 && (
              <div
                className="grid gap-2.5"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(data.summary.length, 4)}, minmax(0, 1fr))`,
                  padding: '16px 26px 12px',
                  backgroundColor: template === 'minimal' ? '#ffffff' : '#faf8f4',
                  borderBottom: '1px solid #e5dfd3',
                }}
              >
                {data.summary.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: template === 'minimal' ? '#faf8f4' : '#ffffff',
                      border: '1px solid #e5dfd3',
                      borderTop:
                        template === 'minimal'
                          ? '3px solid #162a28'
                          : '1px solid #e5dfd3',
                      borderRight:
                        template === 'executive'
                          ? `4px solid ${accentHex}`
                          : '1px solid #e5dfd3',
                      borderRadius: '12px',
                      padding: '10px 10px',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11.5px',
                        color: '#6c757d',
                        fontWeight: 700,
                      }}
                    >
                      {item.label}
                    </div>
                    <div
                      className="tabular-nums"
                      style={{
                        fontSize: '15.5px',
                        fontWeight: 800,
                        marginTop: '3px',
                        color:
                          item.tone === 'positive'
                            ? '#148358'
                            : item.tone === 'negative'
                              ? '#c43b3b'
                              : '#162a28',
                      }}
                    >
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Full-Width Unclipped A4 Table */}
            <div
              style={{
                padding: '16px 26px 22px',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                {data.rows.length === 0 ? (
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '36px 16px',
                      color: '#6c757d',
                      fontSize: '14px',
                      border: '1px dashed #d6cfc2',
                      borderRadius: '12px',
                    }}
                  >
                    لا توجد بيانات لعرضها في هذا الكشف
                  </div>
                ) : (
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: isDenseTable ? '11px' : '12.5px',
                      tableLayout: 'auto',
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          backgroundColor: theadBg,
                          color: theadColor,
                        }}
                      >
                        {data.columns.map((col) => (
                          <th
                            key={col.key}
                            style={{
                              padding: isDenseTable ? '8px 5px' : '9px 8px',
                              textAlign:
                                col.align === 'end'
                                  ? 'left'
                                  : col.align === 'center'
                                    ? 'center'
                                    : 'right',
                              fontWeight: 800,
                              borderBottom: theadBorder,
                              whiteSpace: isDenseTable ? 'normal' : 'nowrap',
                              lineHeight: 1.35,
                            }}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          data-pdf-row="true"
                          style={{
                            backgroundColor:
                              template === 'minimal'
                                ? '#ffffff'
                                : rIdx % 2 === 0
                                  ? '#ffffff'
                                  : '#f9f7f2',
                            borderBottom: '1px solid #e5dfd3',
                          }}
                        >
                          {data.columns.map((col, cIdx) => {
                            const val = row.cells[col.key] ?? '';
                            const isAmountCol =
                              col.isNumeric || cIdx === data.columns.length - 1;
                            const toneColor =
                              isAmountCol && row.tone === 'positive'
                                ? '#148358'
                                : isAmountCol && row.tone === 'negative'
                                  ? '#c43b3b'
                                  : isAmountCol && row.tone === 'accent'
                                    ? '#8a6830'
                                    : '#162a28';
                            return (
                              <td
                                key={col.key}
                                className={col.isNumeric ? 'tabular-nums' : undefined}
                                style={{
                                  padding: isDenseTable ? '7.5px 5px' : '8.5px 8px',
                                  textAlign:
                                    col.align === 'end'
                                      ? 'left'
                                      : col.align === 'center'
                                        ? 'center'
                                        : 'right',
                                  fontWeight: isAmountCol ? 800 : 600,
                                  color: toneColor,
                                  verticalAlign: 'top',
                                  lineHeight: 1.4,
                                  whiteSpace: col.isNumeric ? 'nowrap' : 'normal',
                                  wordBreak: col.isNumeric ? 'normal' : 'break-word',
                                  overflowWrap: col.isNumeric ? 'normal' : 'anywhere',
                                }}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Footer */}
              {(combinedFooter || template === 'executive') && (
                <div
                  style={{
                    marginTop: '20px',
                    paddingTop: '12px',
                    borderTop: '1px solid #e5dfd3',
                    fontSize: '11.5px',
                    color: '#6c757d',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  {template === 'executive' && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '16px',
                        paddingTop: '6px',
                      }}
                    >
                      <div
                        style={{
                          borderTop: '1px dashed #cbd5e1',
                          paddingTop: '6px',
                          minWidth: '150px',
                          textAlign: 'center',
                          fontWeight: 700,
                          color: '#162a28',
                        }}
                      >
                        توقيع / ختم المحل
                      </div>
                      <div
                        style={{
                          borderTop: '1px dashed #cbd5e1',
                          paddingTop: '6px',
                          minWidth: '150px',
                          textAlign: 'center',
                          fontWeight: 700,
                          color: '#162a28',
                        }}
                      >
                        توقيع المستلم
                      </div>
                    </div>
                  )}

                  {combinedFooter && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>{combinedFooter}</span>
                      <span>{data.generatedDate}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Subtle Visual A4 Page Guides (preview only) */}
            {pageBreakPositions.map((offsetY, idx) => (
              <div
                key={offsetY}
                data-pdf-ignore="true"
                className="no-print"
                style={{
                  position: 'absolute',
                  top: `${offsetY}px`,
                  left: 0,
                  right: 0,
                  borderTop: '2px dashed rgba(22, 42, 40, 0.25)',
                  pointerEvents: 'none',
                  display: 'flex',
                  justifyContent: 'center',
                }}
              >
                <span
                  style={{
                    backgroundColor: '#f5f2eb',
                    color: '#162a28',
                    fontSize: '10.5px',
                    fontWeight: 800,
                    padding: '1px 10px',
                    borderRadius: '999px',
                    border: '1px solid #d9c39e',
                    transform: 'translateY(-50%)',
                  }}
                >
                  بداية صفحة A4 رقم {idx + 2}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="bg-white dark:bg-[#171a21] border-t border-[#e5dfd3] dark:border-[#262b35] px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] shrink-0 no-print">
        <div className="max-w-3xl mx-auto flex items-center gap-2.5">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPdf()}
            className="flex-1 py-3 px-4 rounded-2xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[14.5px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-transform disabled:opacity-55"
          >
            <Download className="w-5 h-5" />
            {downloading ? 'جاري تجهيز ملف A4 PDF...' : 'تحميل PDF بمقاس A4'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="py-3 px-4 rounded-2xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[14.5px] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Printer className="w-5 h-5" />
            طباعة A4
          </button>
        </div>
      </div>

      {pendingPdfSave && (
        <div className="absolute inset-0 z-20 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 no-print">
          <div className="bg-[#f5f2eb] dark:bg-[#13161d] w-full max-w-sm rounded-[24px] overflow-hidden border-2 border-[#d9c39e]/80 shadow-2xl">
            <div className="bg-[#162a28] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="m-0 text-[15px] font-extrabold text-[#d9c39e]">
                تحديد مكان واسم تنزيل PDF
              </h3>
              <button
                type="button"
                onClick={() => setPendingPdfSave(null)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] p-2.5 text-[11.5px] text-[#52605d] dark:text-[#cbd5e1] leading-relaxed">
                <strong className="block text-[#162a28] dark:text-[#d9c39e]">
                  مسار مجلد التنزيلات في جهازك:
                </strong>
                {getDownloadsFolderHint()}
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-[#6c757d] mb-1">
                  اسم الملف:
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={pendingPdfSave.fileName}
                  onChange={(e) =>
                    setPendingPdfSave((prev) =>
                      prev ? { ...prev, fileName: e.target.value } : null
                    )
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] px-3 py-2 text-[13px] font-bold"
                />
              </div>
              <div className="space-y-2">
                {canShareFilePayload(
                  normalizePdfName(pendingPdfSave.fileName),
                  'application/pdf'
                ) && (
                  <button
                    type="button"
                    onClick={() => void confirmMobileFolderPdfSave()}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#162a28] text-[#d9c39e] font-extrabold text-[13px] flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    اختيار مجلد آخر / حفظ في الملفات (جوال)
                  </button>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={confirmPendingPdfSave}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-[#d9c39e] text-[#162a28] font-extrabold text-[13px] flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    حفظ في مجلد التنزيلات
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingPdfSave(null)}
                    className="py-2.5 px-4 rounded-xl bg-white dark:bg-[#171a21] border border-[#e5dfd3] dark:border-[#262b35] text-[#6c757d] font-bold text-[13px]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
