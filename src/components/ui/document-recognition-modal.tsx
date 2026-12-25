import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Spacing, Radius } from '@/constants/theme';
import { VectorIcon } from './icons';
import { Badge } from './badge';
import { useI18n } from '@/i18n';
import {
  DocumentRecognitionResult,
  RecognizedDocumentCategory,
  applyDocumentAutoAssignment,
  reclassifyDocument,
  AutoAssignmentExecutionResult,
} from '@/services/documentRecognitionService';

interface DocumentRecognitionModalProps {
  visible: boolean;
  recognition: DocumentRecognitionResult | null;
  onClose: () => void;
  onAssigned: (result: AutoAssignmentExecutionResult) => void;
}

interface TargetOption {
  category: RecognizedDocumentCategory;
  route: string;
  labelDe: string;
  labelEn: string;
  icon: string;
}

const TARGET_OPTIONS: TargetOption[] = [
  {
    category: 'inventory_count',
    route: '/stock-count',
    labelDe: 'Inventurzählung / Bestandsaufnahme',
    labelEn: 'Inventory Count / Stocktake',
    icon: 'ClipboardList',
  },
  {
    category: 'inventory_catalog',
    route: '/inventory/overview',
    labelDe: 'Inventarverwaltung (Artikelkatalog)',
    labelEn: 'Master Inventory (Article Catalog)',
    icon: 'Package',
  },
  {
    category: 'supplier_invoice',
    route: '/invoices',
    labelDe: 'Lieferantenrechnung',
    labelEn: 'Supplier Invoice',
    icon: 'FileText',
  },
  {
    category: 'delivery_note',
    route: '/orders',
    labelDe: 'Lieferschein / Wareneingang',
    labelEn: 'Delivery Note / Goods Receipt',
    icon: 'Truck',
  },
  {
    category: 'pos_receipt',
    route: '/scan',
    labelDe: 'Kassenbon & Rezepturabbuchung',
    labelEn: 'POS Receipt & Recipe BOM',
    icon: 'ScanLine',
  },
  {
    category: 'food_loss',
    route: '/expiration',
    labelDe: 'MHD- & Verlustmanagement',
    labelEn: 'Expiry & Waste Management',
    icon: 'AlertTriangle',
  },
];

export function DocumentRecognitionModal({
  visible,
  recognition,
  onClose,
  onAssigned,
}: DocumentRecognitionModalProps) {
  const insets = useSafeAreaInsets();
  const { language, formatCurrency } = useI18n();
  const isDe = language === 'de';

  const [applying, setApplying] = useState(false);
  const [overrideCategory, setOverrideCategory] = useState<RecognizedDocumentCategory | null>(null);
  const [showTargetPicker, setShowTargetPicker] = useState(false);

  useEffect(() => {
    setOverrideCategory(null);
    setShowTargetPicker(false);
  }, [recognition?.id, recognition?.fileName]);

  if (!recognition) return null;

  const effectiveRecognition =
    overrideCategory && overrideCategory !== recognition.category
      ? reclassifyDocument(recognition, overrideCategory)
      : recognition;

  const activeCategory = effectiveRecognition.category;
  const activeOption =
    TARGET_OPTIONS.find((opt) => opt.category === activeCategory) || TARGET_OPTIONS[0];
  const isPdf = effectiveRecognition.format === 'pdf';
  const isXlsx =
    effectiveRecognition.format === 'xlsx' ||
    effectiveRecognition.format === 'xls' ||
    effectiveRecognition.format === 'csv';

  const handleApply = async () => {
    setApplying(true);
    try {
      const targetOverride =
        activeCategory === 'inventory_count' ? '/stock-count' : effectiveRecognition.targetRoute;
      const result = await applyDocumentAutoAssignment(effectiveRecognition, targetOverride);
      onAssigned(result);
    } finally {
      setApplying(false);
    }
  };

  const getFormatBadge = () => {
    if (isPdf) {
      return { label: 'PDF', bg: '#fee2e2', color: '#dc2626', icon: 'FileText' as const };
    }
    if (effectiveRecognition.format === 'csv') {
      return { label: 'CSV', bg: '#dcfce7', color: '#16a34a', icon: 'Table' as const };
    }
    if (isXlsx) {
      return { label: 'Excel (XLSX)', bg: '#dcfce7', color: '#16a34a', icon: 'Table' as const };
    }
    return {
      label: isDe ? 'Dokument' : 'Document',
      bg: '#e0f2fe',
      color: '#0284c7',
      icon: 'File' as const,
    };
  };

  const badgeInfo = getFormatBadge();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Header Bar */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <View style={[styles.formatIconCircle, { backgroundColor: badgeInfo.bg }]}>
                <VectorIcon name={badgeInfo.icon} size={20} color={badgeInfo.color} strokeWidth={2.4} />
              </View>
              <View style={styles.headerFileCol}>
                <Text style={styles.fileName} numberOfLines={1} ellipsizeMode="middle">
                  {effectiveRecognition.fileName}
                </Text>
                <Text style={styles.fileMeta}>
                  {badgeInfo.label} · {Math.max(1, Math.round((effectiveRecognition.fileSize || 120000) / 1024))} KB
                </Text>
              </View>
              <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
                <VectorIcon name="X" size={20} color={Colors.neutral.textSecondary} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            contentInsetAdjustmentBehavior="never"
          >
            {/* Automatic Recognition Banner */}
            {effectiveRecognition.extractionError || effectiveRecognition.previewItems.length === 0 ? (
              <View style={styles.errorBanner}>
                <View style={styles.recognitionBannerTop}>
                  <View style={styles.recognitionBadge}>
                    <VectorIcon name="AlertTriangle" size={16} color="#dc2626" strokeWidth={2.5} />
                    <Text style={styles.errorBadgeText}>
                      {isDe ? 'Extraktion fehlgeschlagen' : 'Extraction Failed'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.errorTitle}>{effectiveRecognition.categoryLabel}</Text>
                <Text style={styles.errorDescription}>
                  {effectiveRecognition.extractionError ||
                    (isDe
                      ? 'Es wurden keine Positionen in dieser Datei erkannt.'
                      : 'No line items were detected in this file.')}
                </Text>
              </View>
            ) : (
              <View style={styles.recognitionBanner}>
                <View style={styles.recognitionBannerTop}>
                  <View style={styles.recognitionBadge}>
                    <VectorIcon name="CheckCircle2" size={16} color="#059669" strokeWidth={2.5} />
                    <Text style={styles.recognitionBadgeText}>
                      {overrideCategory
                        ? isDe
                          ? 'Manuell gewählt'
                          : 'Manually Selected'
                        : isDe
                        ? 'Automatisch erkannt'
                        : 'Auto-Recognized'}
                    </Text>
                  </View>
                  <View style={styles.confidencePill}>
                    <Text style={styles.confidenceText}>
                      {Math.round(effectiveRecognition.confidence * 100)} % {isDe ? 'Konfidenz' : 'confidence'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.categoryTitle}>{effectiveRecognition.categoryLabel}</Text>
                <Text style={styles.categoryDescription}>{effectiveRecognition.targetDescription}</Text>
              </View>
            )}

            {/* Target Destination / Document Type Selector */}
            <View style={styles.destinationBox}>
              <View style={styles.destinationHeader}>
                <View style={styles.destIconBox}>
                  <VectorIcon name="CornerDownRight" size={16} color={Colors.brand.primary} />
                </View>
                <View style={styles.destInfoCol}>
                  <Text style={styles.destLabel}>
                    {isDe ? 'Dokumenttyp & Ziel:' : 'Document Type & Target:'}
                  </Text>
                  <Text style={styles.destCurrentName} numberOfLines={2}>
                    {isDe ? activeOption.labelDe : activeOption.labelEn}
                  </Text>
                </View>

                <Pressable
                  onPress={() => setShowTargetPicker((prev) => !prev)}
                  style={styles.changeTargetBtn}
                >
                  <Text style={styles.changeTargetText}>
                    {isDe ? 'Ändern' : 'Change'}
                  </Text>
                  <VectorIcon
                    name={showTargetPicker ? 'ChevronUp' : 'ChevronDown'}
                    size={14}
                    color={Colors.brand.primary}
                  />
                </Pressable>
              </View>

              {showTargetPicker && (
                <View style={styles.targetPickerList}>
                  {TARGET_OPTIONS.map((opt) => {
                    const isSelected = activeCategory === opt.category;
                    return (
                      <Pressable
                        key={opt.category}
                        onPress={() => {
                          setOverrideCategory(opt.category);
                          setShowTargetPicker(false);
                        }}
                        style={[
                          styles.targetOptionRow,
                          isSelected && styles.targetOptionSelected,
                        ]}
                      >
                        <VectorIcon
                          name={opt.icon as any}
                          size={16}
                          color={isSelected ? Colors.brand.primary : Colors.neutral.textSecondary}
                        />
                        <Text
                          style={[
                            styles.targetOptionText,
                            isSelected && styles.targetOptionTextSelected,
                          ]}
                        >
                          {isDe ? opt.labelDe : opt.labelEn}
                        </Text>
                        {isSelected && (
                          <VectorIcon name="Check" size={16} color={Colors.brand.primary} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Extracted Details Card */}
            <View style={styles.detailsCard}>
              <Text style={styles.sectionSubtitle}>
                {isDe ? 'Extrahierte Belegdaten' : 'Extracted Document Data'}
              </Text>

              {effectiveRecognition.partnerName && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>
                    {isDe ? 'Partner / Lieferant' : 'Partner / Supplier'}:
                  </Text>
                  <Text style={styles.detailValue} numberOfLines={2} ellipsizeMode="tail">
                    {effectiveRecognition.partnerName}
                  </Text>
                </View>
              )}

              {effectiveRecognition.documentNumber && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{isDe ? 'Belegnummer' : 'Doc Number'}:</Text>
                  <Text style={styles.detailValueHighlight} numberOfLines={1}>
                    {effectiveRecognition.documentNumber}
                  </Text>
                </View>
              )}

              {effectiveRecognition.receivingTemp && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>
                    {isDe ? 'Waren-Temperatur' : 'Receiving Temp'}:
                  </Text>
                  <Text style={[styles.detailValue, { color: '#0284c7' }]} numberOfLines={1}>
                    {effectiveRecognition.receivingTemp}
                  </Text>
                </View>
              )}

              {effectiveRecognition.subtotal !== undefined && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>
                    {isDe ? 'Nettobetrag (Inventarwert)' : 'Net Amount (Inventory Basis)'}:
                  </Text>
                  <Text style={[styles.detailValueBold, { color: '#059669' }]}>
                    {formatCurrency(effectiveRecognition.subtotal, effectiveRecognition.currency)}
                  </Text>
                </View>
              )}

              {effectiveRecognition.totalGross !== undefined && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>
                    {isDe
                      ? `Gesamtbetrag (Brutto${effectiveRecognition.vatRate ? `, inkl. ${effectiveRecognition.vatRate}% MwSt` : ''})`
                      : `Total Gross${effectiveRecognition.vatRate ? ` (incl. ${effectiveRecognition.vatRate}% VAT)` : ''}`}
                    :
                  </Text>
                  <Text style={styles.detailValue}>
                    {formatCurrency(effectiveRecognition.totalGross, effectiveRecognition.currency)}
                  </Text>
                </View>
              )}

              <View style={[styles.detailRow, { alignItems: 'center' }]}>
                <Text style={styles.detailLabel}>
                  {isDe ? 'Erkannte Preisbasis' : 'Detected Price Basis'}:
                </Text>
                <Badge variant={effectiveRecognition.amountBasis === 'gross' ? 'amber' : 'green'}>
                  {effectiveRecognition.amountBasis === 'gross'
                    ? isDe
                      ? 'Brutto → Netto konvertiert'
                      : 'Gross → Converted to Net'
                    : isDe
                    ? 'Netto (exkl. MwSt)'
                    : 'Net (excl. VAT)'}
                </Badge>
              </View>

              {effectiveRecognition.skipDebtDeduction !== undefined &&
                effectiveRecognition.skipDebtDeduction > 0 && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>
                      {isDe ? 'Leergut-Abzug (Skip)' : 'Skip Deduction'}:
                    </Text>
                    <Text style={[styles.detailValue, { color: '#059669', fontWeight: '700' }]}>
                      - {formatCurrency(effectiveRecognition.skipDebtDeduction, effectiveRecognition.currency)}
                    </Text>
                  </View>
                )}

              {effectiveRecognition.detectedUpperGroups &&
                effectiveRecognition.detectedUpperGroups.length > 0 && (
                  <View style={{ marginTop: Spacing.xs }}>
                    <Text style={styles.detailLabel}>
                      {isDe ? 'Erkannte Warengruppen' : 'Detected Groups'}:
                    </Text>
                    <View style={styles.groupChipsRow}>
                      {effectiveRecognition.detectedUpperGroups.map((grp) => (
                        <View key={grp} style={styles.groupChip}>
                          <Text style={styles.groupChipText}>{grp}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
            </View>

            {/* Line Items Preview */}
            <View style={styles.itemsSection}>
              <View style={styles.itemsSectionHeader}>
                <Text style={styles.sectionSubtitle}>
                  {isDe
                    ? `Positionen (${effectiveRecognition.itemsCount})`
                    : `Items (${effectiveRecognition.itemsCount})`}
                </Text>
              </View>

              <View style={styles.itemsList}>
                {effectiveRecognition.previewItems.map((item, idx) => (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      idx < effectiveRecognition.previewItems.length - 1 && styles.itemBorder,
                    ]}
                  >
                    <View style={styles.itemTextCol}>
                      <Text style={styles.itemName} numberOfLines={1} ellipsizeMode="tail">
                        {item.name}
                      </Text>
                      <Text style={styles.itemSub} numberOfLines={1} ellipsizeMode="tail">
                        {item.sku ? `${item.sku} · ` : ''}
                        {item.category || ''}
                      </Text>
                    </View>
                    <View style={styles.itemQtyCol}>
                      <Text style={styles.itemQty}>
                        {item.quantity} {item.unit}
                      </Text>
                      {item.unitPrice !== undefined && (
                        <Text style={styles.itemPrice}>
                          {formatCurrency(item.unitPrice, effectiveRecognition.currency)} / {item.unit}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>

          {/* Footer Actions */}
          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom, Spacing.sm) + Spacing.sm },
            ]}
          >
            <Pressable
              onPress={handleApply}
              disabled={applying || effectiveRecognition.previewItems.length === 0}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.pressed,
                (applying || effectiveRecognition.previewItems.length === 0) && styles.btnDisabled,
              ]}
            >
              {applying ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Text style={styles.primaryBtnText}>
                    {activeCategory === 'inventory_count'
                      ? isDe
                        ? 'Inventur übernehmen & öffnen'
                        : 'Apply Inventory Count & Open'
                      : isDe
                      ? 'Automatisch zuweisen & öffnen'
                      : 'Auto-Assign & Open'}
                  </Text>
                  <VectorIcon name="ArrowRight" size={18} color="#FFFFFF" strokeWidth={2.4} />
                </>
              )}
            </Pressable>

            <Pressable onPress={onClose} disabled={applying} style={styles.cancelBtn}>
              <Text style={styles.cancelBtnText}>{isDe ? 'Abbrechen' : 'Cancel'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
    backgroundColor: '#FFFFFF',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  headerFileCol: {
    flex: 1,
    minWidth: 0,
  },
  formatIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  fileName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  fileMeta: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: Spacing.xs,
    flexShrink: 0,
  },
  scrollView: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  recognitionBanner: {
    backgroundColor: '#f0fdf4',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    marginBottom: Spacing.md,
  },
  errorBanner: {
    backgroundColor: '#fef2f2',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#fecaca',
    marginBottom: Spacing.md,
  },
  errorBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#dc2626',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#7f1d1d',
    marginTop: 2,
  },
  errorDescription: {
    fontSize: 13,
    color: '#991b1b',
    marginTop: 4,
    lineHeight: 18,
  },
  recognitionBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  recognitionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  recognitionBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#059669',
  },
  confidencePill: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  confidenceText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803d',
  },
  categoryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#064e3b',
    marginTop: 2,
  },
  categoryDescription: {
    fontSize: 13,
    color: '#166534',
    marginTop: 4,
    lineHeight: 18,
  },
  detailsCard: {
    backgroundColor: Colors.neutral.surface,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    marginBottom: Spacing.md,
  },
  sectionSubtitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: 4,
  },
  detailLabel: {
    fontSize: 13,
    color: Colors.neutral.textSecondary,
    flexShrink: 0,
    maxWidth: '52%',
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
    flex: 1,
    flexShrink: 1,
    textAlign: 'right',
  },
  detailValueHighlight: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.brand.primary,
    flex: 1,
    flexShrink: 1,
    textAlign: 'right',
  },
  detailValueBold: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.neutral.textPrimary,
    flex: 1,
    flexShrink: 1,
    textAlign: 'right',
  },
  groupChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  groupChip: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  groupChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1d4ed8',
  },
  itemsSection: {
    marginBottom: Spacing.xs,
  },
  itemsSectionHeader: {
    marginBottom: Spacing.xs,
  },
  itemsList: {
    backgroundColor: Colors.neutral.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm + 2,
    gap: Spacing.sm,
  },
  itemTextCol: {
    flex: 1,
    minWidth: 0,
  },
  itemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  itemName: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  itemSub: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    marginTop: 1,
  },
  itemQtyCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  itemQty: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  itemPrice: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
  },
  destinationBox: {
    backgroundColor: '#f8fafc',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    marginBottom: Spacing.md,
  },
  destinationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  destIconBox: {
    width: 32,
    height: 32,
    borderRadius: Radius.md,
    backgroundColor: Colors.brand.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  destInfoCol: {
    flex: 1,
    minWidth: 0,
  },
  destLabel: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    fontWeight: '500',
  },
  destCurrentName: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.brand.primary,
  },
  changeTargetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    flexShrink: 0,
  },
  changeTargetText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.brand.primary,
  },
  targetPickerList: {
    marginTop: Spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    overflow: 'hidden',
  },
  targetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm + 2,
    gap: Spacing.sm,
  },
  targetOptionSelected: {
    backgroundColor: '#f0fdf4',
  },
  targetOptionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: Colors.neutral.textPrimary,
  },
  targetOptionTextSelected: {
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  footer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: Spacing.sm,
  },
  primaryBtn: {
    backgroundColor: Colors.brand.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.lg,
    gap: Spacing.sm,
    shadowColor: Colors.brand.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    flexShrink: 1,
    textAlign: 'center',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  pressed: {
    opacity: 0.85,
  },
});
