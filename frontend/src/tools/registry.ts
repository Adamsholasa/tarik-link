import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import {
  ArrowLeftRight,
  Binary,
  Braces,
  Calculator,
  Calendar,
  CaseSensitive,
  CircleDot,
  Clock,
  Code2,
  Coins,
  Crop,
  FileImage,
  FileStack,
  FileText,
  Hash,
  ImageDown,
  KeyRound,
  Maximize2,
  Palette,
  QrCode,
  Receipt,
  Scale,
  ScanLine,
  Scissors,
  SlidersHorizontal,
  Type,
  type LucideIcon,
} from 'lucide-react';

export type ToolCategory = 'maker' | 'pdf' | 'dev' | 'utility' | 'islamic';

export interface CategoryMeta {
  id: ToolCategory;
  label: string;
  description: string;
}

export const TOOL_CATEGORIES: ReadonlyArray<CategoryMeta> = [
  {
    id: 'maker',
    label: 'Maker',
    description: 'Buat QR Code, teks brat, kartu cuplikan kode, dan tingkatkan kejernihan foto.',
  },
  {
    id: 'pdf',
    label: 'PDF & File',
    description: 'Kompres, resize, konversi PDF ke gambar, serta susun dan gabungkan PDF di browser.',
  },
  {
    id: 'dev',
    label: 'Dev & Teks',
    description: 'Format JSON, Markdown, Base64/URL, terbilang, basis angka, password SHA-256, dan WCAG.',
  },
  {
    id: 'utility',
    label: 'Utilitas',
    description: 'QR Scanner, split bill patungan, diskon, cicilan, BMI, tabungan, dan konverter satuan.',
  },
  {
    id: 'islamic',
    label: 'Islami',
    description: 'Jadwal sholat Kemenag RI, kalkulator zakat, kalender Hijriah, dan tasbih digital.',
  },
];

export function getCategoryLabel(category: ToolCategory): string {
  return TOOL_CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

export interface ToolDefinition {
  id: string;
  name: string;
  category: ToolCategory;
  description: string;
  keywords: ReadonlyArray<string>;
  icon: LucideIcon;
  component: LazyExoticComponent<ComponentType>;
}

export const TOOL_REGISTRY: ReadonlyArray<ToolDefinition> = [
  {
    id: 'qr-generator',
    name: 'QR Code Generator',
    category: 'maker',
    description: 'Buat QR Code dari tautan, teks, atau Wi-Fi dengan warna kustom lalu unduh PNG atau SVG.',
    keywords: ['qr', 'qrcode', 'barcode', 'wifi', 'png', 'svg', 'tautan'],
    icon: QrCode,
    component: lazy(() => import('./components/QrCodeTool')),
  },
  {
    id: 'brat-generator',
    name: 'Brat Text Generator',
    category: 'maker',
    description: 'Render gambar teks bergaya brat bersih langsung di Canvas dengan ukuran dan warna pilihan.',
    keywords: ['brat', 'teks', 'canvas', 'gambar', 'meme', 'png'],
    icon: Type,
    component: lazy(() => import('./components/BratTextTool')),
  },
  {
    id: 'photo-enhancer',
    name: 'Photo Enhancer (Canvas HD)',
    category: 'maker',
    description: 'Atur ketajaman, kontras, kecerahan, dan upscale 2x foto lokal lengkap dengan slider perbandingan.',
    keywords: ['foto', 'enhancer', 'tajam', 'hd', 'upscale', 'canvas', 'gambar', 'filter'],
    icon: SlidersHorizontal,
    component: lazy(() => import('./components/PhotoEnhancerTool')),
  },
  {
    id: 'code-snippet',
    name: 'Code Snippet Card',
    category: 'maker',
    description: 'Ubah potongan kode menjadi kartu gambar HD ber-syntax highlight siap bagikan sebagai PNG.',
    keywords: ['code', 'snippet', 'carbon', 'kode', 'syntax', 'png', 'gambar'],
    icon: Code2,
    component: lazy(() => import('./components/CodeSnippetTool')),
  },
  {
    id: 'photo-watermark',
    name: 'Watermark & Crop Rasio Foto',
    category: 'maker',
    description: 'Potong rasio 1:1, 4:5, 9:16, atau 16:9 dan tambahkan teks watermark sudut atau diagonal.',
    keywords: ['watermark', 'crop', 'rasio', 'foto', 'instagram', 'story', 'png'],
    icon: Crop,
    component: lazy(() => import('./components/PhotoWatermarkTool')),
  },
  {
    id: 'image-compressor',
    name: 'Image Compressor & Converter',
    category: 'pdf',
    description: 'Kompres batch gambar lokal, ubah format ke WebP/JPEG/PNG, dan pantau penghematan ukuran.',
    keywords: ['kompres', 'compress', 'gambar', 'webp', 'jpeg', 'png', 'resize', 'foto'],
    icon: ImageDown,
    component: lazy(() => import('./components/ImageCompressorTool')),
  },
  {
    id: 'pdf-suite',
    name: 'Images to PDF & Gabung PDF',
    category: 'pdf',
    description: 'Susun gambar JPG/PNG menjadi PDF atau gabungkan banyak file PDF langsung di browser.',
    keywords: ['pdf', 'merge', 'gabung', 'gambar ke pdf', 'a4', 'dokumen', 'file'],
    icon: FileStack,
    component: lazy(() => import('./components/PdfSuiteTool')),
  },
  {
    id: 'pdf-split',
    name: 'PDF Split & Putar Halaman',
    category: 'pdf',
    description: 'Ekstrak rentang halaman tertentu dari PDF dan putar orientasi halaman langsung di browser.',
    keywords: ['pdf', 'split', 'pisahkan', 'putar', 'rotate', 'halaman', 'ekstrak'],
    icon: Scissors,
    component: lazy(() => import('./components/PdfSplitTool')),
  },
  {
    id: 'pdf-to-image',
    name: 'PDF ke Gambar',
    category: 'pdf',
    description: 'Render setiap halaman PDF menjadi gambar PNG atau JPEG resolusi pilihan langsung di browser.',
    keywords: ['pdf', 'gambar', 'image', 'png', 'jpeg', 'render', 'halaman'],
    icon: FileImage,
    component: lazy(() => import('./components/PdfToImageTool')),
  },
  {
    id: 'image-resizer',
    name: 'Image Resizer Presisi',
    category: 'pdf',
    description: 'Ubah dimensi gambar piksel atau persentase dengan kunci rasio dan preset IG, YouTube, atau Pas Foto.',
    keywords: ['resize', 'gambar', 'foto', 'dimensi', 'pas foto', 'instagram', 'preset'],
    icon: Maximize2,
    component: lazy(() => import('./components/ImageResizerTool')),
  },
  {
    id: 'json-formatter',
    name: 'JSON Formatter & Validator',
    category: 'dev',
    description: 'Rapikan indentasi JSON, padatkan menjadi satu baris, dan deteksi posisi error sintaks.',
    keywords: ['json', 'format', 'minify', 'validator', 'parser', 'kode', 'dev'],
    icon: Braces,
    component: lazy(() => import('./components/JsonFormatterTool')),
  },
  {
    id: 'markdown-preview',
    name: 'Markdown Editor & Preview',
    category: 'dev',
    description: 'Tulis dan pratinjau Markdown secara aman bebas XSS lalu salin atau unduh file .md.',
    keywords: ['markdown', 'md', 'editor', 'preview', 'dokumen', 'teks'],
    icon: FileText,
    component: lazy(() => import('./components/MarkdownPreviewTool')),
  },
  {
    id: 'base64-url',
    name: 'Base64 & URL Encoder/Decoder',
    category: 'dev',
    description: 'Encode dan decode Base64 UTF-8, URL encoding, serta konversi file lokal ke Data URI.',
    keywords: ['base64', 'url', 'encode', 'decode', 'data uri', 'utf8', 'teks'],
    icon: Binary,
    component: lazy(() => import('./components/Base64UrlTool')),
  },
  {
    id: 'word-case',
    name: 'Word Counter & Case Converter',
    category: 'dev',
    description: 'Hitung kata, karakter, kalimat, waktu baca, dan ubah format huruf ke camelCase atau slug.',
    keywords: ['word', 'counter', 'kata', 'karakter', 'case', 'slug', 'camel', 'snake'],
    icon: CaseSensitive,
    component: lazy(() => import('./components/WordCaseTool')),
  },
  {
    id: 'password-sha256',
    name: 'Password & SHA-256 Generator',
    category: 'dev',
    description: 'Buat kata sandi acak yang kuat serta hitung hash SHA-256 secara aman di browser.',
    keywords: ['password', 'sandi', 'sha256', 'hash', 'crypto', 'keamanan'],
    icon: KeyRound,
    component: lazy(() => import('./components/PasswordShaTool')),
  },
  {
    id: 'color-wcag',
    name: 'Color Picker & WCAG Checker',
    category: 'dev',
    description: 'Konversi warna HEX, RGB, dan HSL instan serta uji rasio kontras teks AA/AAA.',
    keywords: ['warna', 'color', 'hex', 'rgb', 'hsl', 'wcag', 'kontras', 'a11y'],
    icon: Palette,
    component: lazy(() => import('./components/ColorWcagTool')),
  },
  {
    id: 'number-words',
    name: 'Terbilang & Konverter Angka',
    category: 'dev',
    description: 'Konversi nominal Rupiah hingga triliunan ke terbilang formal serta biner, oktal, hex, dan Romawi.',
    keywords: ['terbilang', 'rupiah', 'angka', 'biner', 'oktal', 'hex', 'romawi', 'basis'],
    icon: Hash,
    component: lazy(() => import('./components/NumberWordsTool')),
  },
  {
    id: 'discount-installment',
    name: 'Kalkulator Diskon & Cicilan',
    category: 'utility',
    description: 'Hitung harga akhir setelah diskon bertingkat, total hemat, dan cicilan bulanan Rupiah.',
    keywords: ['diskon', 'promo', 'cicilan', 'rupiah', 'harga', 'kredit', 'hemat'],
    icon: Calculator,
    component: lazy(() => import('./components/DiscountInstallmentTool')),
  },
  {
    id: 'bmi-savings',
    name: 'Kalkulator BMI & Target Tabungan',
    category: 'utility',
    description: 'Cek indeks massa tubuh ideal serta estimasi waktu tercapainya target tabungan rutin.',
    keywords: ['bmi', 'berat', 'ideal', 'tabungan', 'nabung', 'target', 'kalkulator'],
    icon: Scale,
    component: lazy(() => import('./components/BmiSavingsTool')),
  },
  {
    id: 'unit-converter',
    name: 'Konverter Satuan & Kecepatan Data',
    category: 'utility',
    description: 'Konversi data digital, kecepatan internet (Mbps ke MB/s), panjang, berat, dan suhu.',
    keywords: ['konverter', 'satuan', 'mbps', 'kecepatan', 'data', 'suhu', 'panjang', 'berat'],
    icon: ArrowLeftRight,
    component: lazy(() => import('./components/UnitConverterTool')),
  },
  {
    id: 'qr-scanner',
    name: 'QR Code Scanner',
    category: 'utility',
    description: 'Pindai QR Code dari unggahan gambar atau kamera langsung dan deteksi tautan aman.',
    keywords: ['qr', 'scanner', 'kamera', 'barcode', 'scan', 'pindai', 'link'],
    icon: ScanLine,
    component: lazy(() => import('./components/QrScannerTool')),
  },
  {
    id: 'split-bill',
    name: 'Split Bill / Patungan',
    category: 'utility',
    description: 'Hitung patungan per item atau bagi rata lengkap dengan pajak, service, ongkir, diskon, dan ekspor WhatsApp.',
    keywords: ['split bill', 'patungan', 'tagihan', 'pajak', 'ongkir', 'whatsapp', 'makan'],
    icon: Receipt,
    component: lazy(() => import('./components/SplitBillTool')),
  },
  {
    id: 'zakat-calculator',
    name: 'Kalkulator Zakat',
    category: 'islamic',
    description: 'Hitung Zakat Penghasilan dan Zakat Maal dengan nisab 85 gram emas yang bisa disesuaikan.',
    keywords: ['zakat', 'maal', 'penghasilan', 'nisab', 'emas', 'islami'],
    icon: Coins,
    component: lazy(() => import('./components/ZakatCalculatorTool')),
  },
  {
    id: 'hijri-calendar',
    name: 'Kalender & Konverter Hijriah',
    category: 'islamic',
    description: 'Lihat tanggal Hijriah hari ini dan konversi tanggal Masehi ke Hijriah langsung di browser.',
    keywords: ['hijriah', 'kalender', 'islam', 'konverter', 'masehi', 'ramadhan'],
    icon: Calendar,
    component: lazy(() => import('./components/HijriCalendarTool')),
  },
  {
    id: 'digital-tasbih',
    name: 'Tasbih Digital',
    category: 'islamic',
    description: 'Penghitung dzikir tombol besar dengan target putaran, konfirmasi reset, dan simpan otomatis.',
    keywords: ['tasbih', 'dzikir', 'counter', 'islami', 'subhanallah', 'hitung'],
    icon: CircleDot,
    component: lazy(() => import('./components/DigitalTasbihTool')),
  },
  {
    id: 'prayer-times',
    name: 'Jadwal Sholat',
    category: 'islamic',
    description: 'Jadwal sholat harian Kemenag RI per kota Indonesia lengkap dengan hitung mundur waktu berikutnya dan cache offline.',
    keywords: ['sholat', 'salat', 'jadwal', 'adzan', 'imsak', 'subuh', 'maghrib', 'kemenag'],
    icon: Clock,
    component: lazy(() => import('./components/PrayerTimesTool')),
  },
];

export function findToolById(toolId: string): ToolDefinition | undefined {
  return TOOL_REGISTRY.find((tool) => tool.id === toolId);
}
