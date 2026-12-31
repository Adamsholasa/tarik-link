import { useMemo, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Check, Copy, Download, Plus, Trash2 } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText, formatRupiah, triggerBlobDownload } from '../utils/browserHelpers';

interface InvoiceItem {
  id: string;
  name: string;
  qty: number;
  price: number;
}

function toWinAnsiSafe(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
    .trim();
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function InvoicePdfTool() {
  const [senderName, setSenderName] = useState('Studio SHOLIX Digital');
  const [clientName, setClientName] = useState('PT Maju Bersama');
  const [invoiceNo, setInvoiceNo] = useState('INV-2026-001');
  const [invoiceDate, setInvoiceDate] = useState(todayIso);

  const [items, setItems] = useState<InvoiceItem[]>([
    { id: 'item-1', name: 'Desain Landing Page Responsif', qty: 1, price: 1500000 },
    { id: 'item-2', name: 'Optimasi Kecepatan & PWA', qty: 1, price: 750000 },
  ]);

  const [discountInput, setDiscountInput] = useState('150000');
  const [taxPctInput, setTaxPctInput] = useState('11');
  const [shippingInput, setShippingInput] = useState('0');
  const [notes, setNotes] = useState(
    'Pembayaran transfer ke BCA 1234567890 a.n. Studio SHOLIX Digital maksimal 7 hari kerja.',
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: 'Item Layanan Baru',
        qty: 1,
        price: 100000,
      },
    ]);
  };

  const updateItem = (id: string, patch: Partial<InvoiceItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const totals = useMemo(() => {
    const subtotal = items.reduce(
      (sum, it) => sum + Math.max(0, it.qty) * Math.max(0, it.price),
      0,
    );
    const discount = Math.min(subtotal, Math.max(0, Number.parseFloat(discountInput) || 0));
    const afterDiscount = Math.max(0, subtotal - discount);
    const taxPct = Math.max(0, Number.parseFloat(taxPctInput) || 0);
    const taxAmount = Math.round((afterDiscount * taxPct) / 100);
    const shipping = Math.max(0, Number.parseFloat(shippingInput) || 0);
    const grandTotal = afterDiscount + taxAmount + shipping;

    return {
      subtotal,
      discount,
      taxPct,
      taxAmount,
      shipping,
      grandTotal,
    };
  }, [discountInput, items, shippingInput, taxPctInput]);

  const handleCopySummary = async () => {
    const lines = [
      `*INVOICE ${invoiceNo.trim() || 'TANPA NOMOR'}*`,
      `Dari: ${senderName.trim() || '-'}`,
      `Untuk: ${clientName.trim() || '-'}`,
      `Tanggal: ${invoiceDate || '-'}`,
      '',
      ...items.map(
        (it, idx) =>
          `${idx + 1}. ${it.name.trim() || 'Item'} (${it.qty}x ${formatRupiah(it.price)}) = ${formatRupiah(it.qty * it.price)}`,
      ),
      '',
      `Subtotal: ${formatRupiah(totals.subtotal)}`,
      ...(totals.discount > 0 ? [`Diskon: -${formatRupiah(totals.discount)}`] : []),
      ...(totals.taxAmount > 0 ? [`Pajak (${totals.taxPct}%): ${formatRupiah(totals.taxAmount)}`] : []),
      ...(totals.shipping > 0 ? [`Ongkir: ${formatRupiah(totals.shipping)}`] : []),
      `*Total Tagihan: ${formatRupiah(totals.grandTotal)}*`,
      ...(notes.trim() ? ['', `Catatan: ${notes.trim()}`] : []),
    ];

    const ok = await copyPlainText(lines.join('\n'));
    if (ok) {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    }
  };

  const handleDownloadPdf = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setIsGenerating(true);

    try {
      const pdfDoc = await PDFDocument.create();
      const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const pageWidth = 595.28;
      const pageHeight = 841.89;
      const margin = 44;
      const contentWidth = pageWidth - margin * 2;

      const navy = rgb(0.09, 0.094, 0.153);
      const purple = rgb(0.384, 0.235, 0.918);
      const muted = rgb(0.36, 0.38, 0.48);
      const border = rgb(0.86, 0.85, 0.82);
      const subtleBg = rgb(0.96, 0.95, 0.93);

      let page = pdfDoc.addPage([pageWidth, pageHeight]);
      let y = pageHeight - 48;

      const wrapLines = (text: string, maxWidth: number, fontSize: number, bold = false): string[] => {
        const font = bold ? fontBold : fontRegular;
        const safe = toWinAnsiSafe(text);
        if (!safe) return [''];
        const words = safe.split(' ');
        const lines: string[] = [];
        let current = '';
        for (const word of words) {
          const test = current ? `${current} ${word}` : word;
          if (font.widthOfTextAtSize(test, fontSize) <= maxWidth) {
            current = test;
          } else {
            if (current) lines.push(current);
            current = word;
          }
        }
        if (current) lines.push(current);
        return lines.length > 0 ? lines : [''];
      };

      const ensureSpace = (neededHeight: number) => {
        if (y - neededHeight < 52) {
          page = pdfDoc.addPage([pageWidth, pageHeight]);
          y = pageHeight - 48;
        }
      };

      // Top header bar
      page.drawRectangle({
        x: margin,
        y: y - 44,
        width: contentWidth,
        height: 54,
        color: navy,
      });

      page.drawRectangle({
        x: margin,
        y: y - 44,
        width: 6,
        height: 54,
        color: purple,
      });

      page.drawText('INVOICE', {
        x: margin + 20,
        y: y - 18,
        size: 18,
        font: fontBold,
        color: rgb(1, 1, 1),
      });

      const invLabel = toWinAnsiSafe(invoiceNo || 'INV-001');
      const invLabelWidth = fontBold.widthOfTextAtSize(invLabel, 11);
      page.drawText(invLabel, {
        x: pageWidth - margin - 18 - invLabelWidth,
        y: y - 14,
        size: 11,
        font: fontBold,
        color: rgb(0.78, 0.95, 0.42),
      });

      const dateLabel = toWinAnsiSafe(`Tanggal: ${invoiceDate || '-'}`);
      const dateWidth = fontRegular.widthOfTextAtSize(dateLabel, 9.5);
      page.drawText(dateLabel, {
        x: pageWidth - margin - 18 - dateWidth,
        y: y - 31,
        size: 9.5,
        font: fontRegular,
        color: rgb(0.86, 0.87, 0.94),
      });

      y -= 76;

      // Sender & Client columns
      page.drawText('DARI / PENGIRIM', {
        x: margin,
        y,
        size: 8.5,
        font: fontBold,
        color: muted,
      });
      page.drawText('DITAGIHKAN KEPADA', {
        x: margin + contentWidth * 0.52,
        y,
        size: 8.5,
        font: fontBold,
        color: muted,
      });

      y -= 16;
      const senderLines = wrapLines(senderName || '-', contentWidth * 0.46, 11, true);
      const clientLines = wrapLines(clientName || '-', contentWidth * 0.46, 11, true);
      const maxPartyLines = Math.max(senderLines.length, clientLines.length);

      for (let i = 0; i < maxPartyLines; i += 1) {
        if (senderLines[i]) {
          page.drawText(senderLines[i], {
            x: margin,
            y: y - i * 14,
            size: 11,
            font: fontBold,
            color: navy,
          });
        }
        if (clientLines[i]) {
          page.drawText(clientLines[i], {
            x: margin + contentWidth * 0.52,
            y: y - i * 14,
            size: 11,
            font: fontBold,
            color: navy,
          });
        }
      }

      y -= maxPartyLines * 14 + 20;

      // Table Header
      const drawTableHeader = () => {
        page.drawRectangle({
          x: margin,
          y: y - 20,
          width: contentWidth,
          height: 24,
          color: subtleBg,
        });
        page.drawText('DESKRIPSI ITEM', {
          x: margin + 10,
          y: y - 12,
          size: 8.5,
          font: fontBold,
          color: muted,
        });
        page.drawText('QTY', {
          x: margin + contentWidth * 0.54,
          y: y - 12,
          size: 8.5,
          font: fontBold,
          color: muted,
        });
        page.drawText('HARGA', {
          x: margin + contentWidth * 0.65,
          y: y - 12,
          size: 8.5,
          font: fontBold,
          color: muted,
        });
        const subHdr = 'SUBTOTAL';
        const subHdrW = fontBold.widthOfTextAtSize(subHdr, 8.5);
        page.drawText(subHdr, {
          x: pageWidth - margin - 10 - subHdrW,
          y: y - 12,
          size: 8.5,
          font: fontBold,
          color: muted,
        });
        y -= 28;
      };

      drawTableHeader();

      // Table rows
      for (const item of items) {
        const nameLines = wrapLines(item.name || 'Item', contentWidth * 0.48, 10, false);
        const rowH = Math.max(24, nameLines.length * 14 + 10);
        if (y - rowH < 72) {
          page = pdfDoc.addPage([pageWidth, pageHeight]);
          y = pageHeight - 48;
          drawTableHeader();
        }

        nameLines.forEach((line, idx) => {
          page.drawText(line, {
            x: margin + 10,
            y: y - 8 - idx * 13,
            size: 10,
            font: fontRegular,
            color: navy,
          });
        });

        page.drawText(String(Math.max(0, item.qty)), {
          x: margin + contentWidth * 0.54,
          y: y - 8,
          size: 10,
          font: fontRegular,
          color: navy,
        });

        page.drawText(toWinAnsiSafe(formatRupiah(item.price)), {
          x: margin + contentWidth * 0.65,
          y: y - 8,
          size: 9.5,
          font: fontRegular,
          color: muted,
        });

        const rowSubText = toWinAnsiSafe(formatRupiah(item.qty * item.price));
        const rowSubW = fontBold.widthOfTextAtSize(rowSubText, 10);
        page.drawText(rowSubText, {
          x: pageWidth - margin - 10 - rowSubW,
          y: y - 8,
          size: 10,
          font: fontBold,
          color: navy,
        });

        page.drawLine({
          start: { x: margin, y: y - rowH + 4 },
          end: { x: pageWidth - margin, y: y - rowH + 4 },
          thickness: 0.6,
          color: border,
        });

        y -= rowH;
      }

      y -= 14;
      ensureSpace(140);

      // Summary block on right
      const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [
        { label: 'Subtotal', value: formatRupiah(totals.subtotal) },
      ];
      if (totals.discount > 0) {
        summaryRows.push({ label: 'Diskon', value: `-${formatRupiah(totals.discount)}` });
      }
      if (totals.taxAmount > 0) {
        summaryRows.push({ label: `Pajak (${totals.taxPct}%)`, value: formatRupiah(totals.taxAmount) });
      }
      if (totals.shipping > 0) {
        summaryRows.push({ label: 'Ongkir', value: formatRupiah(totals.shipping) });
      }

      const sumLeftX = margin + contentWidth * 0.52;
      for (const row of summaryRows) {
        page.drawText(toWinAnsiSafe(row.label), {
          x: sumLeftX,
          y,
          size: 10,
          font: fontRegular,
          color: muted,
        });
        const valText = toWinAnsiSafe(row.value);
        const valW = fontBold.widthOfTextAtSize(valText, 10);
        page.drawText(valText, {
          x: pageWidth - margin - 10 - valW,
          y,
          size: 10,
          font: fontBold,
          color: navy,
        });
        y -= 18;
      }

      y -= 4;
      page.drawRectangle({
        x: sumLeftX - 8,
        y: y - 16,
        width: pageWidth - margin - (sumLeftX - 8),
        height: 30,
        color: subtleBg,
      });
      page.drawText('TOTAL TAGIHAN', {
        x: sumLeftX,
        y: y - 5,
        size: 10.5,
        font: fontBold,
        color: navy,
      });
      const grandText = toWinAnsiSafe(formatRupiah(totals.grandTotal));
      const grandW = fontBold.widthOfTextAtSize(grandText, 12);
      page.drawText(grandText, {
        x: pageWidth - margin - 10 - grandW,
        y: y - 5,
        size: 12,
        font: fontBold,
        color: purple,
      });

      y -= 44;

      if (notes.trim()) {
        const noteLines = wrapLines(notes, contentWidth - 24, 9.5, false);
        const boxH = noteLines.length * 13 + 30;
        ensureSpace(boxH + 10);
        page.drawRectangle({
          x: margin,
          y: y - boxH + 14,
          width: contentWidth,
          height: boxH,
          color: subtleBg,
          borderColor: border,
          borderWidth: 0.75,
        });
        page.drawText('CATATAN & INFO PEMBAYARAN', {
          x: margin + 12,
          y: y - 2,
          size: 8.5,
          font: fontBold,
          color: muted,
        });
        noteLines.forEach((line, idx) => {
          page.drawText(line, {
            x: margin + 12,
            y: y - 18 - idx * 13,
            size: 9.5,
            font: fontRegular,
            color: navy,
          });
        });
      }

      const bytes = await pdfDoc.save();
      const safeName = (invoiceNo.trim() || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '-');
      triggerBlobDownload(
        new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
        `${safeName}.pdf`,
      );
      setStatusMsg(`PDF ${safeName}.pdf berhasil dibuat dan diunduh.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat file PDF invoice.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="space-y-5 p-5 sm:p-6 lg:col-span-7">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="inv-sender"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Nama Pengirim / Toko
            </label>
            <input
              id="inv-sender"
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Contoh: Toko Berkah Jaya"
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="inv-client"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Nama Klien / Penerima
            </label>
            <input
              id="inv-client"
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="inv-number"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Nomor Invoice
            </label>
            <input
              id="inv-number"
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder="INV-2026-001"
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="inv-date"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Tanggal Invoice
            </label>
            <input
              id="inv-date"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Daftar Item Tagihan</h3>
            <button
              type="button"
              onClick={addItem}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Item
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-5">
                  <label
                    htmlFor={`inv-item-name-${item.id}`}
                    className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Nama Item #{idx + 1}
                  </label>
                  <input
                    id={`inv-item-name-${item.id}`}
                    type="text"
                    value={item.name}
                    onChange={(e) => updateItem(item.id, { name: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:col-span-5">
                  <div>
                    <label
                      htmlFor={`inv-item-qty-${item.id}`}
                      className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Qty
                    </label>
                    <input
                      id={`inv-item-qty-${item.id}`}
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) =>
                        updateItem(item.id, {
                          qty: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                        })
                      }
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-mono-tabular text-[var(--text-primary)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`inv-item-price-${item.id}`}
                      className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Harga (Rp)
                    </label>
                    <input
                      id={`inv-item-price-${item.id}`}
                      type="number"
                      min={0}
                      step={1000}
                      value={item.price}
                      onChange={(e) =>
                        updateItem(item.id, {
                          price: Math.max(0, Number.parseFloat(e.target.value) || 0),
                        })
                      }
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-mono-tabular text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div className="flex justify-end sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    disabled={items.length <= 1}
                    aria-label={`Hapus item ${idx + 1}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--status-err-fg)] disabled:opacity-45"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="inv-discount"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Diskon (Rp)
            </label>
            <input
              id="inv-discount"
              type="number"
              min={0}
              step={1000}
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="inv-tax"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Pajak / PPN (%)
            </label>
            <input
              id="inv-tax"
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={taxPctInput}
              onChange={(e) => setTaxPctInput(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="inv-shipping"
              className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
            >
              Ongkir (Rp)
            </label>
            <input
              id="inv-shipping"
              type="number"
              min={0}
              step={1000}
              value={shippingInput}
              onChange={(e) => setShippingInput(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm font-mono-tabular text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="inv-notes"
            className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
          >
            Catatan & Info Rekening Transfer
          </label>
          <textarea
            id="inv-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Nomor rekening bank, e-wallet, atau batas jatuh tempo..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] p-3.5 text-sm text-[var(--text-primary)]"
          />
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Pratinjau Invoice</h3>
            <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-ground)] px-2.5 py-1 text-xs font-semibold font-mono-tabular text-[var(--text-secondary)]">
              {invoiceNo || 'INV-001'}
            </span>
          </div>

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-soft)] pb-3">
              <div>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Dari</p>
                <p className="text-sm font-bold text-[var(--text-primary)]">{senderName || '-'}</p>
              </div>
              <div className="sm:text-right">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Untuk</p>
                <p className="text-sm font-bold text-[var(--text-primary)]">{clientName || '-'}</p>
              </div>
            </div>

            <div className="space-y-2">
              {items.map((it) => (
                <div key={it.id} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--text-primary)]">
                      {it.name || 'Item'}
                    </p>
                    <p className="text-xs font-mono-tabular text-[var(--text-secondary)]">
                      {it.qty} x {formatRupiah(it.price)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold font-mono-tabular text-[var(--text-primary)]">
                    {formatRupiah(it.qty * it.price)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-[var(--border-soft)] pt-3 text-sm">
              <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                <span>Subtotal</span>
                <span className="font-mono-tabular">{formatRupiah(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                  <span>Diskon</span>
                  <span className="font-mono-tabular">-{formatRupiah(totals.discount)}</span>
                </div>
              )}
              {totals.taxAmount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                  <span>Pajak ({totals.taxPct}%)</span>
                  <span className="font-mono-tabular">{formatRupiah(totals.taxAmount)}</span>
                </div>
              )}
              {totals.shipping > 0 && (
                <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                  <span>Ongkir</span>
                  <span className="font-mono-tabular">{formatRupiah(totals.shipping)}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-soft)] pt-2.5 text-base font-extrabold text-[var(--text-primary)]">
                <span>Total Tagihan</span>
                <span className="font-mono-tabular">{formatRupiah(totals.grandTotal)}</span>
              </div>
            </div>

            {notes.trim() && (
              <p className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                {notes}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-3">
          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--status-err-fg)]/25 bg-[var(--status-err-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--status-err-fg)]"
            >
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p
              role="status"
              className="rounded-xl border border-[var(--status-ok-fg)]/25 bg-[var(--status-ok-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--status-ok-fg)]"
            >
              {statusMsg}
            </p>
          )}

          <div className="flex flex-col gap-3">
            <button
              type="button"
              disabled={isGenerating}
              onClick={handleDownloadPdf}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-55"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {isGenerating ? 'Menyiapkan PDF...' : 'Unduh PDF Invoice'}
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              {copiedSummary ? (
                <Check className="h-4 w-4 text-[var(--status-ok-fg)]" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copiedSummary ? 'Ringkasan Tagihan Tersalin!' : 'Salin Ringkasan Tagihan'}
            </button>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
