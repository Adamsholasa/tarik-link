import { useMemo, useState } from 'react';
import { Check, Copy, Plus, Trash2, UserPlus } from 'lucide-react';

import { SpotlightCard } from '../../components/MotionPrimitives';
import { copyPlainText, formatRupiah } from '../utils/browserHelpers';

type SplitMode = 'equal' | 'per-item';

interface Participant {
  id: string;
  name: string;
}

interface BillItem {
  id: string;
  name: string;
  price: number;
  qty: number;
  assignedIds: string[];
}

interface PersonSummary {
  id: string;
  name: string;
  subtotal: number;
  taxAndService: number;
  shipping: number;
  discount: number;
  total: number;
}

export default function SplitBillTool() {
  const [mode, setMode] = useState<SplitMode>('equal');
  const [useDirectTotal, setUseDirectTotal] = useState(false);
  const [directTotalInput, setDirectTotalInput] = useState('180000');

  const [participants, setParticipants] = useState<Participant[]>([
    { id: 'p1', name: 'Andi' },
    { id: 'p2', name: 'Budi' },
    { id: 'p3', name: 'Citra' },
  ]);
  const [newPersonName, setNewPersonName] = useState('');

  const [items, setItems] = useState<BillItem[]>([
    { id: 'i1', name: 'Nasi Goreng Spesial', price: 42000, qty: 2, assignedIds: ['p1', 'p2'] },
    { id: 'i2', name: 'Ayam Bakar Madu', price: 48000, qty: 1, assignedIds: ['p3'] },
    { id: 'i3', name: 'Es Teh Manis', price: 12000, qty: 3, assignedIds: ['p1', 'p2', 'p3'] },
  ]);

  const [taxPct, setTaxPct] = useState('10');
  const [servicePct, setServicePct] = useState('5');
  const [shippingFee, setShippingFee] = useState('10000');
  const [discountAmount, setDiscountAmount] = useState('15000');
  const [copiedWa, setCopiedWa] = useState(false);

  const participantIds = useMemo(() => participants.map((p) => p.id), [participants]);

  const addParticipant = () => {
    const clean = newPersonName.trim();
    if (!clean) return;
    const id = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    setParticipants((prev) => [...prev, { id, name: clean }]);
    setItems((prev) =>
      prev.map((item) => ({ ...item, assignedIds: [...item.assignedIds, id] })),
    );
    setNewPersonName('');
  };

  const removeParticipant = (id: string) => {
    if (participants.length <= 1) return;
    setParticipants((prev) => prev.filter((p) => p.id !== id));
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        assignedIds: item.assignedIds.filter((pid) => pid !== id),
      })),
    );
  };

  const addItem = () => {
    const id = `i-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev,
      { id, name: 'Menu Baru', price: 25000, qty: 1, assignedIds: [...participantIds] },
    ]);
  };

  const updateItem = (id: string, patch: Partial<BillItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const toggleItemAssignee = (itemId: string, personId: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const exists = it.assignedIds.includes(personId);
        const nextIds = exists
          ? it.assignedIds.filter((pid) => pid !== personId)
          : [...it.assignedIds, personId];
        return { ...it, assignedIds: nextIds };
      }),
    );
  };

  const removeItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const calculation = useMemo(() => {
    const safeTax = Math.max(0, Number.parseFloat(taxPct) || 0);
    const safeService = Math.max(0, Number.parseFloat(servicePct) || 0);
    const safeShipping = Math.max(0, Number.parseFloat(shippingFee) || 0);
    const safeDiscount = Math.max(0, Number.parseFloat(discountAmount) || 0);

    const n = Math.max(1, participants.length);
    const itemsSubtotal = items.reduce(
      (sum, it) => sum + Math.max(0, it.price) * Math.max(0, it.qty),
      0,
    );
    const baseSubtotal =
      mode === 'equal' && useDirectTotal
        ? Math.max(0, Number.parseFloat(directTotalInput) || 0)
        : itemsSubtotal;

    const totalTax = baseSubtotal * (safeTax / 100);
    const totalService = baseSubtotal * (safeService / 100);
    const grandTotal = Math.max(0, baseSubtotal + totalTax + totalService + safeShipping - safeDiscount);

    const perPersonSub = new Map<string, number>();
    for (const p of participants) {
      perPersonSub.set(p.id, 0);
    }

    if (mode === 'equal') {
      const share = baseSubtotal / n;
      for (const p of participants) {
        perPersonSub.set(p.id, share);
      }
    } else {
      for (const it of items) {
        const lineTotal = Math.max(0, it.price) * Math.max(0, it.qty);
        const validAssignees = it.assignedIds.filter((pid) => perPersonSub.has(pid));
        const targets = validAssignees.length > 0 ? validAssignees : participantIds;
        const share = lineTotal / Math.max(1, targets.length);
        for (const pid of targets) {
          perPersonSub.set(pid, (perPersonSub.get(pid) ?? 0) + share);
        }
      }
    }

    const totalSubAllocated = Array.from(perPersonSub.values()).reduce((a, b) => a + b, 0);

    const breakdown: PersonSummary[] = participants.map((p) => {
      const sub = perPersonSub.get(p.id) ?? 0;
      const ratio = totalSubAllocated > 0 ? sub / totalSubAllocated : 1 / n;
      const taxSvc = (totalTax + totalService) * ratio;
      const ship = safeShipping / n;
      const disc = safeDiscount * ratio;
      const total = Math.max(0, Math.round(sub + taxSvc + ship - disc));

      return {
        id: p.id,
        name: p.name,
        subtotal: Math.round(sub),
        taxAndService: Math.round(taxSvc),
        shipping: Math.round(ship),
        discount: Math.round(disc),
        total,
      };
    });

    return {
      baseSubtotal: Math.round(baseSubtotal),
      totalTax: Math.round(totalTax),
      totalService: Math.round(totalService),
      safeShipping: Math.round(safeShipping),
      safeDiscount: Math.round(safeDiscount),
      grandTotal: Math.round(grandTotal),
      breakdown,
    };
  }, [
    directTotalInput,
    discountAmount,
    items,
    mode,
    participantIds,
    participants,
    servicePct,
    shippingFee,
    taxPct,
    useDirectTotal,
  ]);

  const handleCopyWhatsApp = async () => {
    const lines = [
      '*Ringkasan Patungan (SHOLIX)*',
      `Mode: ${mode === 'equal' ? 'Bagi Rata' : 'Pilih per Item'}`,
      `Subtotal: ${formatRupiah(calculation.baseSubtotal)}`,
    ];
    if (calculation.totalTax > 0) lines.push(`Pajak: ${formatRupiah(calculation.totalTax)}`);
    if (calculation.totalService > 0) lines.push(`Service: ${formatRupiah(calculation.totalService)}`);
    if (calculation.safeShipping > 0) lines.push(`Ongkir: ${formatRupiah(calculation.safeShipping)}`);
    if (calculation.safeDiscount > 0) lines.push(`Diskon: -${formatRupiah(calculation.safeDiscount)}`);
    lines.push(`*Total Tagihan: ${formatRupiah(calculation.grandTotal)}*`, '', '*Rincian per Orang:*');
    for (const person of calculation.breakdown) {
      lines.push(`- ${person.name}: *${formatRupiah(person.total)}*`);
    }

    if (await copyPlainText(lines.join('\n'))) {
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 1800);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-7">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Metode patungan" className="grid grid-cols-2 gap-2">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'equal'}
                onClick={() => setMode('equal')}
                className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                  mode === 'equal'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Bagi Rata
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'per-item'}
                onClick={() => {
                  setMode('per-item');
                  setUseDirectTotal(false);
                }}
                className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                  mode === 'per-item'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Pilih per Item
              </button>
            </div>

            {mode === 'equal' && (
              <button
                type="button"
                aria-pressed={useDirectTotal}
                onClick={() => setUseDirectTotal((prev) => !prev)}
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                  useDirectTotal
                    ? 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-ground)] text-[var(--text-secondary)]'
                }`}
              >
                {useDirectTotal ? 'Input Total Langsung: Aktif' : 'Atau Masukkan Total Langsung'}
              </button>
            )}
          </div>

          {mode === 'equal' && useDirectTotal ? (
            <div>
              <label
                htmlFor="split-direct-total"
                className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]"
              >
                Total Tagihan Sebelum Pajak & Biaya (Rp)
              </label>
              <input
                id="split-direct-total"
                type="number"
                min={0}
                step={1000}
                value={directTotalInput}
                onChange={(e) => setDirectTotalInput(e.target.value)}
                className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-base font-bold text-[var(--text-primary)]"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Daftar Item ({items.length})
                </h3>
                <button
                  type="button"
                  onClick={addItem}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Item</span>
                </button>
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="space-y-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`item-name-${item.id}`}
                          className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Nama Item #{idx + 1}
                        </label>
                        <input
                          id={`item-name-${item.id}`}
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItem(item.id, { name: e.target.value })}
                          className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label
                          htmlFor={`item-price-${item.id}`}
                          className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Harga (Rp)
                        </label>
                        <input
                          id={`item-price-${item.id}`}
                          type="number"
                          min={0}
                          step={500}
                          value={item.price}
                          onChange={(e) =>
                            updateItem(item.id, {
                              price: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                            })
                          }
                          className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                        />
                      </div>

                      <div className="flex items-end gap-2 sm:col-span-3">
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor={`item-qty-${item.id}`}
                            className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                          >
                            Qty
                          </label>
                          <input
                            id={`item-qty-${item.id}`}
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) =>
                              updateItem(item.id, {
                                qty: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={items.length <= 1}
                          aria-label={`Hapus ${item.name}`}
                          onClick={() => removeItem(item.id)}
                          className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--status-err-fg)] hover:text-[var(--status-err-fg)] disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {mode === 'per-item' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs font-semibold text-[var(--text-secondary)]">
                          Ditanggung oleh:
                        </span>
                        {participants.map((p) => {
                          const picked = item.assignedIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              aria-pressed={picked}
                              onClick={() => toggleItemAssignee(item.id, p.id)}
                              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                                picked
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                                  : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {p.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label
                htmlFor="split-tax"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Pajak (%)
              </label>
              <input
                id="split-tax"
                type="number"
                min={0}
                step="0.5"
                value={taxPct}
                onChange={(e) => setTaxPct(e.target.value)}
                className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="split-service"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Service (%)
              </label>
              <input
                id="split-service"
                type="number"
                min={0}
                step="0.5"
                value={servicePct}
                onChange={(e) => setServicePct(e.target.value)}
                className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="split-shipping"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Ongkir (Rp)
              </label>
              <input
                id="split-shipping"
                type="number"
                min={0}
                step={1000}
                value={shippingFee}
                onChange={(e) => setShippingFee(e.target.value)}
                className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="split-discount"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Diskon (Rp)
              </label>
              <input
                id="split-discount"
                type="number"
                min={0}
                step={1000}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-sm font-bold text-[var(--text-primary)]">
              Peserta Patungan ({participants.length})
            </h3>
            <div className="flex gap-2">
              <label htmlFor="split-new-person" className="sr-only">
                Nama peserta baru
              </label>
              <input
                id="split-new-person"
                type="text"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addParticipant();
                  }
                }}
                placeholder="Tambah nama peserta..."
                className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-sm text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={addParticipant}
                aria-label="Tambah peserta patungan"
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-ground)] px-3.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Total Tagihan Akhir
              </span>
              <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">
                {formatRupiah(calculation.grandTotal)}
              </span>
            </div>
            <p className="font-mono-tabular mt-1 text-xs text-[var(--text-secondary)]">
              Subtotal {formatRupiah(calculation.baseSubtotal)} · Pajak {formatRupiah(calculation.totalTax)} · Service {formatRupiah(calculation.totalService)}
            </p>
          </div>

          <div className="space-y-2.5">
            {calculation.breakdown.map((person) => (
              <div
                key={person.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-ground)] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {person.name}
                  </p>
                  <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                    Item {formatRupiah(person.subtotal)}
                    {person.taxAndService > 0 ? ` + Biaya ${formatRupiah(person.taxAndService)}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-sm font-bold text-[var(--accent)]">
                    {formatRupiah(person.total)}
                  </span>
                  <button
                    type="button"
                    disabled={participants.length <= 1}
                    aria-label={`Hapus peserta ${person.name}`}
                    onClick={() => removeParticipant(person.id)}
                    className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--status-err-fg)] hover:text-[var(--status-err-fg)] disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyWhatsApp()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          {copiedWa ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Ringkasan Tersalin!</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Salin Ringkasan ke WhatsApp</span>
            </>
          )}
        </button>
      </SpotlightCard>
    </div>
  );
}
