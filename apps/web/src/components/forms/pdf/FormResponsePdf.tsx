// REQ-24: PDF document for a form response. Built with @react-pdf/renderer so
// the SAME component renders in the browser (download) and in the worker
// (BullMQ fallback). Branding comes from the form's `pdfSettings`.
//
// RTL: when `dir === 'rtl'` the page flips text alignment. Noto Sans Arabic
// is registered only when the font file is present in `/public/fonts/`; the
// caller passes `arabicFontPath` if available, otherwise the default Helvetica
// is used (Latin only).

import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image,
  Font,
} from '@react-pdf/renderer';
import type { FormField } from '@ga10/shared';

export interface PdfSettings {
  logoPath?: string;
  headerTitle?: string;
  footerNote?: string;
  pageSize?: 'A4' | 'LETTER';
  orientation?: 'portrait' | 'landscape';
}

export interface FormResponsePdfProps {
  formName: string;
  fields: FormField[];
  values: Record<string, unknown>;
  settings?: PdfSettings;
  dir?: 'ltr' | 'rtl';
  submittedAt?: string;
}

// Register Noto Sans Arabic when the font ships in /public/fonts. Guarded so a
// missing file doesn't crash registration at import time.
try {
  Font.register({
    family: 'NotoSansArabic',
    src: '/fonts/NotoSansArabic-Regular.ttf',
  });
} catch {
  // font not present — Latin fallback only
}

function displayValue(_field: FormField, value: unknown): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) {
    return value
      .map((v) =>
        v && typeof v === 'object'
          ? String((v as { label?: unknown }).label ?? (v as { code?: unknown }).code ?? JSON.stringify(v))
          : String(v),
      )
      .join(', ');
  }
  if (typeof value === 'object') {
    const o = value as { label?: unknown; code?: unknown };
    return String(o.label ?? o.code ?? JSON.stringify(value));
  }
  return String(value);
}

export function FormResponsePdf({
  formName,
  fields,
  values,
  settings,
  dir = 'ltr',
  submittedAt,
}: FormResponsePdfProps) {
  const isRtl = dir === 'rtl';
  const styles = makeStyles(isRtl);
  return (
    <Document>
      <Page
        size={settings?.pageSize ?? 'A4'}
        orientation={settings?.orientation ?? 'portrait'}
        style={styles.page}
      >
        <View style={styles.header}>
          {settings?.logoPath ? <Image src={settings.logoPath} style={styles.logo} /> : null}
          <View style={styles.headerText}>
            <Text style={styles.title}>{settings?.headerTitle ?? formName}</Text>
            {submittedAt ? <Text style={styles.subtitle}>{submittedAt}</Text> : null}
          </View>
        </View>

        <View style={styles.body}>
          {fields
            .filter((f) => !(f as { pdf?: { hidden?: boolean } }).pdf?.hidden)
            .map((f) => (
              <View key={f.name} style={styles.row} wrap={false}>
                <Text style={styles.label}>{f.label ?? f.name}</Text>
                <Text style={styles.value}>{displayValue(f, values[f.name])}</Text>
              </View>
            ))}
        </View>

        {settings?.footerNote ? (
          <Text style={styles.footer} fixed>
            {settings.footerNote}
          </Text>
        ) : null}
      </Page>
    </Document>
  );
}

function makeStyles(isRtl: boolean) {
  const align = isRtl ? 'right' : 'left';
  const fontFamily = isRtl ? 'NotoSansArabic' : 'Helvetica';
  return StyleSheet.create({
    page: { padding: 40, fontSize: 11, fontFamily, color: '#111' },
    header: {
      flexDirection: isRtl ? 'row-reverse' : 'row',
      alignItems: 'center',
      marginBottom: 20,
      borderBottom: '1pt solid #e5e7eb',
      paddingBottom: 12,
    },
    logo: { width: 64, height: 64, objectFit: 'contain', marginRight: isRtl ? 0 : 12, marginLeft: isRtl ? 12 : 0 },
    headerText: { flex: 1 },
    title: { fontSize: 18, fontWeight: 700, textAlign: align },
    subtitle: { fontSize: 10, color: '#6b7280', textAlign: align, marginTop: 2 },
    body: { flexDirection: 'column', gap: 8 },
    row: { flexDirection: 'column', gap: 2, marginBottom: 6 },
    label: { fontSize: 9, color: '#6b7280', textAlign: align },
    value: { fontSize: 12, textAlign: align },
    footer: {
      position: 'absolute',
      bottom: 24,
      left: 40,
      right: 40,
      fontSize: 8,
      color: '#9ca3af',
      textAlign: 'center',
    },
  });
}
