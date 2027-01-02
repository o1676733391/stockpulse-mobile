import { Button } from '@/components/ui/button';
import { DesktopAccessNotice } from '@/components/ui/desktop-access-notice';
import { VectorIcon } from '@/components/ui/icons';
import { Colors, Radius, Shadows, Spacing } from '@/constants/theme';
import { useI18n } from '@/i18n/I18nContext';
import { customUnitService, DEFAULT_UNITS } from '@/services/customUnitService';
import { inventoryService } from '@/services/inventoryService';
import { UpperGroup, upperGroupService } from '@/services/upperGroupService';
import { vatSettingsService } from '@/services/vatSettingsService';
import { InventoryItem } from '@/types/inventory';
import {
  AmountBasis,
  WeightBasis,
  calculateNetAmount,
  calculateNetQuantity,
} from '@/utils/netGrossCalculator';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface AddEditInventoryModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (item: InventoryItem) => void;
  initialItem?: InventoryItem | null;
}

export function AddEditInventoryModal({
  visible,
  onClose,
  onSuccess,
  initialItem,
}: AddEditInventoryModalProps) {
  const insets = useSafeAreaInsets();
  const { t, language, currency, currencySymbol, formatCurrency } = useI18n();
  const isDe = language === 'de';
  const isEdit = !!initialItem;

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState<string>('pcs');
  const [availableUnits, setAvailableUnits] = useState<string[]>([...DEFAULT_UNITS]);
  const [showNewUnitForm, setShowNewUnitForm] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [unitManuallySelected, setUnitManuallySelected] = useState(false);
  const [targetStock, setTargetStock] = useState('0');
  const [safetyStock, setSafetyStock] = useState('0');
  const [costPerUnit, setCostPerUnit] = useState('0');
  const [costInputBasis, setCostInputBasis] = useState<AmountBasis>('net');
  const [costVatRate, setCostVatRate] = useState<number>(() =>
    vatSettingsService.getDefaultRate(currency)
  );
  const [customVatInput, setCustomVatInput] = useState('');
  const [availableVatRates, setAvailableVatRates] = useState<number[]>(() =>
    vatSettingsService.getAvailableRates(currency)
  );
  const [storageArea, setStorageArea] = useState('');
  const [shelfLifeDays, setShelfLifeDays] = useState('0');
  const [barcode, setBarcode] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [stockInputBasis, setStockInputBasis] = useState<WeightBasis>('net');
  const [tareWeight, setTareWeight] = useState('0');

  // Upper Groups (Obergruppen) state
  const [upperGroups, setUpperGroups] = useState<UpperGroup[]>([]);
  const [showNewGroupForm, setShowNewGroupForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState<'food' | 'drinks'>('drinks');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const syncUnits = (units: string[]) => {
      if (!mounted) return;
      if (initialItem?.unit && !units.some((u) => u.toLowerCase() === initialItem.unit.toLowerCase())) {
        setAvailableUnits([...units, initialItem.unit]);
      } else {
        setAvailableUnits(units);
      }
    };
    customUnitService.getAllUnits().then(syncUnits);
    const unsubscribeUnits = customUnitService.subscribe(() => {
      customUnitService.getAllUnits().then(syncUnits);
    });
    return () => {
      mounted = false;
      unsubscribeUnits();
    };
  }, [visible, initialItem]);

  useEffect(() => {
    let mounted = true;
    upperGroupService.getAllGroups().then((groups) => {
      if (!mounted) return;
      setUpperGroups(groups);
      if (initialItem?.category) {
        setCategory(initialItem.category);
      } else if (groups.length > 0 && !category) {
        const firstLabel = upperGroupService.getGroupLabel(groups[0], language);
        setCategory(firstLabel);
      }
    });
    const unsubscribe = upperGroupService.subscribe(() => {
      upperGroupService.getAllGroups().then((groups) => {
        if (mounted) setUpperGroups(groups);
      });
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [visible, initialItem, language]);

  useEffect(() => {
    let mounted = true;
    const syncVat = () => {
      if (!mounted) return;
      setAvailableVatRates(vatSettingsService.getAvailableRates(currency));
    };
    void vatSettingsService.load(currency).then(syncVat);
    const unsubVat = vatSettingsService.subscribe(syncVat);
    return () => {
      mounted = false;
      unsubVat();
    };
  }, [visible, currency]);

  useEffect(() => {
    if (initialItem) {
      setSku(initialItem.sku || '');
      setName(initialItem.name || '');
      setCategory(initialItem.category || '');
      setUnit(initialItem.unit || 'pcs');
      setTargetStock(String(initialItem.targetStock ?? 0));
      setSafetyStock(String(initialItem.safetyStock ?? 0));
      setCostPerUnit(String(initialItem.costPerUnit ?? 0));
      setCostInputBasis('net');
      const initialVat =
        initialItem.defaultVatRate !== undefined
          ? initialItem.defaultVatRate
          : vatSettingsService.getDefaultRate(currency);
      setCostVatRate(initialVat);
      setCustomVatInput(String(initialVat));
      setStorageArea(initialItem.storageArea || '');
      setShelfLifeDays(String(initialItem.shelfLifeDays ?? 0));
      setBarcode(initialItem.barcode || '');
      setInitialStock(String(initialItem.physicalStock ?? 0));
      setStockInputBasis('net');
      setTareWeight('0');
      setUnitManuallySelected(true);
    } else {
      const defVat = vatSettingsService.getDefaultRate(currency);
      setSku(`ART-${Math.floor(1000 + Math.random() * 9000)}`);
      setName('');
      setUnit('pcs');
      setTargetStock('0');
      setSafetyStock('0');
      setCostPerUnit('0');
      setCostVatRate(defVat);
      setCustomVatInput(String(defVat));
      setStorageArea('');
      setShelfLifeDays('0');
      setBarcode('');
      setInitialStock('0');
      setTareWeight('0');
      setCostInputBasis('net');
      setStockInputBasis('net');
      setUnitManuallySelected(false);
    }
    setShowNewGroupForm(false);
    setNewGroupName('');
    setShowNewUnitForm(false);
    setNewUnitName('');
    setErrorMessage(null);
  }, [initialItem, visible, currency]);

  const handleCreateCustomUpperGroup = async () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    const created = await upperGroupService.addCustomGroup(
      trimmed,
      newGroupType,
      newGroupType === 'drinks' ? 'bottle' : 'kg'
    );
    const label = upperGroupService.getGroupLabel(created, language);
    setCategory(label);
    setNewGroupName('');
    setShowNewGroupForm(false);
  };

  const handleCreateCustomUnit = async () => {
    const trimmed = newUnitName.trim();
    if (!trimmed) return;
    const createdUnit = await customUnitService.addCustomUnit(trimmed);
    setUnit(createdUnit);
    setUnitManuallySelected(true);
    setNewUnitName('');
    setShowNewUnitForm(false);
  };

  const handleApplyCustomVat = async (rawText: string, saveToPresets: boolean = false) => {
    setCustomVatInput(rawText);
    const parsed = parseFloat(rawText.replace(',', '.'));
    if (!isNaN(parsed) && parsed >= 0 && parsed <= 50) {
      const rounded = Math.round(parsed * 100) / 100;
      setCostVatRate(rounded);
      if (saveToPresets) {
        await vatSettingsService.addCustomVatRate(rounded);
        setAvailableVatRates(vatSettingsService.getAvailableRates(currency));
      }
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setErrorMessage(t('itemModal.validationNameRequired') || t('inventory.fillRequired'));
      return;
    }
    if (!sku.trim()) {
      setErrorMessage(t('inventory.fillRequired'));
      return;
    }

    const targetNum = Math.max(0, parseFloat(targetStock.replace(',', '.')) || 0);
    const safetyNum = Math.max(0, parseFloat(safetyStock.replace(',', '.')) || 0);
    const rawCostNum = Math.max(0, parseFloat(costPerUnit.replace(',', '.')) || 0);
    const netCostCalc = calculateNetAmount(rawCostNum, costInputBasis, costVatRate);
    const costNum = netCostCalc.netAmount;
    const rawInitStockNum = Math.max(0, parseFloat(initialStock.replace(',', '.')) || 0);
    const tareNum = Math.max(0, parseFloat(tareWeight.replace(',', '.')) || 0);
    const netStockCalc = calculateNetQuantity(rawInitStockNum, stockInputBasis, tareNum);
    const parsedShelf = parseInt(shelfLifeDays, 10);
    const shelfNum = !isNaN(parsedShelf) && parsedShelf > 0 ? parsedShelf : undefined;
    const selectedCategory =
      category.trim() ||
      (upperGroups[0] ? upperGroupService.getGroupLabel(upperGroups[0], language) : 'General');
    const selectedUnit = unit.trim() || 'pcs';

    try {
      setSubmitting(true);
      setErrorMessage(null);

      if (isEdit && initialItem) {
        const payload: Partial<InventoryItem> = {
          name: name.trim(),
          category: selectedCategory,
          unit: selectedUnit,
          targetStock: targetNum,
          safetyStock: safetyNum,
          costPerUnit: costNum,
          costBasis: 'net',
          defaultVatRate: costVatRate,
          storageArea: storageArea.trim() || undefined,
          shelfLifeDays: shelfNum,
          barcode: barcode.trim() || undefined,
        };

        const updated = await inventoryService.updateItem(initialItem.id, payload);

        // If user also adjusted the current physical stock in the edit modal, apply delta via stock adjustment
        const prevPhys = Number(initialItem.physicalStock ?? 0);
        const desiredPhys = netStockCalc.netQuantity;
        const stockDelta = Math.round((desiredPhys - prevPhys) * 10000) / 10000;
        if (Math.abs(stockDelta) > 0.0001) {
          try {
            await inventoryService.adjustStock(
              initialItem.id,
              stockDelta,
              'MANUAL_CORRECTION',
              'Updated current stock via item edit'
            );
            updated.physicalStock = desiredPhys;
            updated.theoreticalStock = desiredPhys;
            updated.status =
              desiredPhys <= 0
                ? 'critical'
                : safetyNum > 0 && desiredPhys < safetyNum
                ? 'low'
                : targetNum > 0 && desiredPhys > targetNum * 1.5
                ? 'overstock'
                : 'healthy';
          } catch {
            // Metadata update already succeeded; keep returned stock if adjustment failed
          }
        }

        onSuccess(updated);
        onClose();
      } else {
        const payload: Partial<InventoryItem> = {
          sku: sku.trim().toUpperCase(),
          name: name.trim(),
          category: selectedCategory,
          unit: selectedUnit,
          targetStock: targetNum,
          safetyStock: safetyNum,
          costPerUnit: costNum,
          costBasis: 'net',
          defaultVatRate: costVatRate,
          tareWeight: tareNum > 0 ? tareNum : undefined,
          storageArea: storageArea.trim() || undefined,
          shelfLifeDays: shelfNum,
          barcode: barcode.trim() || undefined,
          physicalStock: netStockCalc.netQuantity,
        };

        const created = await inventoryService.createItem(payload);
        onSuccess(created);
        onClose();
      }
    } catch (err: any) {
      setErrorMessage(err?.message || t('errors.serverError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleCol}>
              <Text style={styles.title}>
                {isEdit ? t('itemModal.editTitle') : t('itemModal.addTitle')}
              </Text>
              <Text style={styles.subtitle}>
                {isEdit ? t('itemModal.editSubtitle') : t('itemModal.addSubtitle')}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <VectorIcon name="X" size={20} color={Colors.neutral.textSecondary} />
            </Pressable>
          </View>

          {/* Error Banner */}
          {errorMessage && (
            <View style={styles.errorBox}>
              <VectorIcon name="AlertCircle" size={16} color={Colors.critical.main} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {/* Form Scroll */}
          <ScrollView
            style={styles.formScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            contentInsetAdjustmentBehavior="never"
            keyboardShouldPersistTaps="handled"
          >
            {/* Desktop / PC Access Notice */}
            <DesktopAccessNotice compact />

            {/* Upper Group (Obergruppe / Kategorie) Selector */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelWithActionRow}>
                <Text
                  style={[styles.label, { flex: 1 }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {t('itemModal.upperGroupLabel')}
                </Text>
                <Pressable
                  onPress={() => setShowNewGroupForm((prev) => !prev)}
                  style={styles.addGroupInlineBtn}
                >
                  <VectorIcon
                    name={showNewGroupForm ? 'X' : 'Plus'}
                    size={13}
                    color={Colors.brand.primary}
                  />
                  <Text style={styles.addGroupInlineText} numberOfLines={1}>
                    {isDe ? 'Neue Obergruppe' : 'New Group'}
                  </Text>
                </Pressable>
              </View>

              {/* Inline Create Custom Upper Group Form */}
              {showNewGroupForm && (
                <View style={styles.newGroupCard}>
                  <Text style={styles.newGroupCardTitle}>{t('upperGroups.modalTitle')}</Text>
                  <Text style={styles.newGroupCardSub}>{t('upperGroups.modalSubtitle')}</Text>

                  <View style={styles.typeToggleRow}>
                    <Pressable
                      onPress={() => {
                        setNewGroupType('drinks');
                      }}
                      style={[
                        styles.typeToggleChip,
                        newGroupType === 'drinks' && styles.typeToggleChipActive,
                      ]}
                    >
                      <VectorIcon
                        name="Coffee"
                        size={14}
                        color={
                          newGroupType === 'drinks'
                            ? Colors.brand.dark
                            : Colors.neutral.textSecondary
                        }
                      />
                      <Text
                        style={[
                          styles.typeToggleText,
                          newGroupType === 'drinks' && styles.typeToggleTextActive,
                        ]}
                      >
                        {t('upperGroups.typeDrinks')}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        setNewGroupType('food');
                      }}
                      style={[
                        styles.typeToggleChip,
                        newGroupType === 'food' && styles.typeToggleChipActive,
                      ]}
                    >
                      <VectorIcon
                        name="Box"
                        size={14}
                        color={
                          newGroupType === 'food'
                            ? Colors.brand.dark
                            : Colors.neutral.textSecondary
                        }
                      />
                      <Text
                        style={[
                          styles.typeToggleText,
                          newGroupType === 'food' && styles.typeToggleTextActive,
                        ]}
                      >
                        {t('upperGroups.typeFood')}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.newGroupInputRow}>
                    <TextInput
                      value={newGroupName}
                      onChangeText={setNewGroupName}
                      placeholder={t('itemModal.newGroupInputPlaceholder')}
                      placeholderTextColor={Colors.neutral.textTertiary}
                      autoComplete="off"
                      textContentType="none"
                      importantForAutofill="no"
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable
                      onPress={handleCreateCustomUpperGroup}
                      style={styles.createGroupConfirmBtn}
                    >
                      <Text style={styles.createGroupConfirmText}>
                        {t('itemModal.createGroupBtn')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.unitChipsRow}
              >
                {upperGroupService.getGroupsTree().map(({ group, depth }) => {
                  const groupLabel = upperGroupService.getGroupLabel(group, language);
                  const displayLabel = depth > 0 ? upperGroupService.getGroupPath(group.id, language) : groupLabel;
                  const active =
                    category === groupLabel ||
                    category === displayLabel ||
                    upperGroupService.resolveGroup(category)?.id === group.id;
                  const isDrinkGroup = group.type === 'drinks';

                  return (
                    <Pressable
                      key={group.id}
                      onPress={() => {
                        setCategory(displayLabel);
                        if (!unitManuallySelected && !isEdit && isDrinkGroup && (unit === 'kg' || unit === 'g')) {
                          setUnit('bottle');
                        }
                      }}
                      style={[styles.unitChip, active && styles.unitChipActive]}
                    >
                      <View style={styles.groupChipInner}>
                        <VectorIcon
                          name={depth > 0 ? 'Folder' : isDrinkGroup ? 'Coffee' : 'Box'}
                          size={13}
                          color={active ? Colors.brand.dark : Colors.neutral.textSecondary}
                        />
                        <Text style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                          {displayLabel}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* SKU & Name Row */}
            <View style={styles.formRow}>
              <View style={[styles.formCol, { flex: 1 }]}>
                <Text
                  style={styles.label}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {isDe ? 'Art.-Nr. (SKU) *' : `${t('inventory.skuCode')} *`}
                </Text>
                <TextInput
                  value={sku}
                  onChangeText={setSku}
                  placeholder="z. B. DRK-001"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  editable={!isEdit}
                  autoCapitalize="characters"
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={[styles.input, isEdit && styles.inputDisabled]}
                />
              </View>

              <View style={[styles.formCol, { flex: 2 }]}>
                <Text style={styles.label} numberOfLines={1}>
                  {t('itemModal.nameLabel')}
                </Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder={t('itemModal.namePlaceholder')}
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>
            </View>

            {/* Unit Selector (Built-in + Custom Units) */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelWithActionRow}>
                <Text style={styles.label}>{t('inventory.unitSelect')} *</Text>
                <Pressable
                  onPress={() => setShowNewUnitForm((prev) => !prev)}
                  style={styles.addGroupInlineBtn}
                >
                  <VectorIcon
                    name={showNewUnitForm ? 'X' : 'Plus'}
                    size={13}
                    color={Colors.brand.primary}
                  />
                  <Text style={styles.addGroupInlineText}>
                    {isDe ? 'Eigene Einheit' : 'Custom Unit'}
                  </Text>
                </Pressable>
              </View>

              {showNewUnitForm && (
                <View style={styles.newGroupCard}>
                  <Text style={styles.newGroupCardTitle}>
                    {isDe ? 'Eigene Maßeinheit definieren' : 'Define Custom Unit of Measure'}
                  </Text>
                  <Text style={styles.newGroupCardSub}>
                    {isDe
                      ? 'z. B. 75cl, 37.5cl, Kiste, Fass, Flasche, Bund, Portion'
                      : 'e.g. 75cl, 37.5cl, crate, keg, bunch, portion'}
                  </Text>
                  <View style={styles.newGroupInputRow}>
                    <TextInput
                      value={newUnitName}
                      onChangeText={setNewUnitName}
                      placeholder={isDe ? 'z. B. 75cl, Kiste, Bund...' : 'e.g. 75cl, crate, bunch...'}
                      placeholderTextColor={Colors.neutral.textTertiary}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={handleCreateCustomUnit}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable
                      onPress={handleCreateCustomUnit}
                      style={styles.createGroupConfirmBtn}
                    >
                      <Text style={styles.createGroupConfirmText}>
                        {isDe ? 'Übernehmen' : 'Add'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.unitChipsRow}
              >
                {availableUnits.map((u) => {
                  const active = unit === u;
                  return (
                    <Pressable
                      key={u}
                      onPress={() => {
                        setUnit(u);
                        setUnitManuallySelected(true);
                      }}
                      style={[styles.unitChip, active && styles.unitChipActive]}
                    >
                      <Text style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                        {u}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => setShowNewUnitForm(true)}
                  style={styles.addUnitChip}
                >
                  <VectorIcon name="Plus" size={12} color={Colors.brand.dark} />
                  <Text style={styles.addUnitChipText}>
                    {isDe ? 'Eigene' : 'Custom'}
                  </Text>
                </Pressable>
              </ScrollView>
            </View>

            {/* Par Level & Safety Stock */}
            <View style={styles.formRow}>
              <View style={[styles.formCol, { flex: 1 }]}>
                <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('inventory.targetStock')}
                </Text>
                <TextInput
                  value={targetStock}
                  onChangeText={setTargetStock}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>

              <View style={[styles.formCol, { flex: 1 }]}>
                <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('inventory.safetyStock')}
                </Text>
                <TextInput
                  value={safetyStock}
                  onChangeText={setSafetyStock}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>
            </View>

            {/* Cost & Current / Initial Stock */}
            <View style={styles.formRow}>
              <View style={[styles.formCol, { flex: 1 }]}>
                <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {t('inventory.costPerUnit')} ({currencySymbol} · {costInputBasis === 'net' ? t('netGross.netShort', { defaultValue: 'Net' }) : t('netGross.grossShort', { defaultValue: 'Gross' })})
                </Text>
                <TextInput
                  value={costPerUnit}
                  onChangeText={setCostPerUnit}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>

              <View style={[styles.formCol, { flex: 1 }]}>
                <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {isEdit
                    ? t('inventory.currentStock', { defaultValue: isDe ? 'Ist-Bestand' : 'Current Stock' })
                    : t('inventory.initialStock')}{' '}
                  ({stockInputBasis === 'net' ? t('netGross.netShort', { defaultValue: 'Net' }) : t('netGross.grossShort', { defaultValue: 'Gross' })})
                </Text>
                <TextInput
                  value={initialStock}
                  onChangeText={setInitialStock}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>
            </View>

            {/* Net vs Gross (VAT & Tare) Determination Panel */}
            <View style={styles.netGrossPanel}>
              <View style={styles.netGrossHeaderRow}>
                <VectorIcon name="ShieldCheck" size={14} color={Colors.brand.primary} />
                <Text style={styles.netGrossHeaderText}>
                  {t('netGross.inventoryAlwaysNet', {
                    defaultValue: 'Inventory is always stored as Net amount',
                  })}
                </Text>
              </View>

              <View style={styles.netGrossToggleRow}>
                <Text style={styles.netGrossMiniLabel}>
                  {t('netGross.priceInputBasis', { defaultValue: 'Price Input' })}:
                </Text>
                <View style={styles.miniPillGroup}>
                  {(['net', 'gross'] as AmountBasis[]).map((b) => (
                    <Pressable
                      key={b}
                      onPress={() => setCostInputBasis(b)}
                      style={[
                        styles.miniPill,
                        costInputBasis === b && styles.miniPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniPillText,
                          costInputBasis === b && styles.miniPillTextActive,
                        ]}
                      >
                        {b === 'net'
                          ? t('netGross.netLabel', { defaultValue: 'Net' })
                          : t('netGross.grossLabel', { defaultValue: 'Gross' })}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {costInputBasis === 'gross' && (
                <>
                  <View style={styles.netGrossToggleRow}>
                    <Text style={styles.netGrossMiniLabel}>
                      {isDe ? 'MwSt.-Satz:' : 'VAT Rate:'}
                    </Text>
                    <View style={styles.vatRatesWrap}>
                      {availableVatRates.map((rate) => (
                        <Pressable
                          key={String(rate)}
                          onPress={() => {
                            setCostVatRate(rate);
                            setCustomVatInput(String(rate));
                          }}
                          style={[
                            styles.miniPill,
                            styles.vatRateChip,
                            costVatRate === rate && styles.miniPillActiveAmber,
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniPillText,
                              costVatRate === rate && styles.miniPillTextActiveAmber,
                            ]}
                          >
                            {rate}%
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  <View style={styles.customVatInlineRow}>
                    <Text style={styles.netGrossMiniLabel}>
                      {isDe ? 'Eigene MwSt. (%):' : 'Custom VAT (%):'}
                    </Text>
                    <TextInput
                      value={customVatInput}
                      onChangeText={(txt) => void handleApplyCustomVat(txt, false)}
                      onEndEditing={() => void handleApplyCustomVat(customVatInput, true)}
                      keyboardType="decimal-pad"
                      placeholder="8.1"
                      placeholderTextColor={Colors.neutral.textTertiary}
                      autoComplete="off"
                      textContentType="none"
                      importantForAutofill="no"
                      style={styles.vatMiniInput}
                    />
                    <Pressable
                      onPress={() => void handleApplyCustomVat(customVatInput, true)}
                      style={styles.saveVatBtn}
                    >
                      <Text style={styles.saveVatBtnText}>
                        {isDe ? 'Übernehmen' : 'Apply'}
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={styles.netCalculatedHint}>
                    {t('netGross.computedNetCost', {
                      net: formatCurrency(
                        calculateNetAmount(
                          parseFloat(costPerUnit.replace(',', '.')) || 0,
                          'gross',
                          costVatRate,
                        ).netAmount,
                      ),
                      vat: costVatRate,
                      defaultValue: `Saved Inventory Net Cost: ${formatCurrency(
                        calculateNetAmount(
                          parseFloat(costPerUnit.replace(',', '.')) || 0,
                          'gross',
                          costVatRate,
                        ).netAmount,
                      )} (excl. ${costVatRate}% VAT)`,
                    })}
                  </Text>
                </>
              )}

              {!isEdit && (
                <>
                  <View style={[styles.netGrossToggleRow, { marginTop: 4 }]}>
                    <Text style={styles.netGrossMiniLabel}>
                      {t('netGross.weightInputBasis', { defaultValue: 'Qty / Weight' })}:
                    </Text>
                    <View style={styles.miniPillGroup}>
                      {(['net', 'gross'] as WeightBasis[]).map((wb) => (
                        <Pressable
                          key={wb}
                          onPress={() => setStockInputBasis(wb)}
                          style={[
                            styles.miniPill,
                            stockInputBasis === wb && styles.miniPillActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniPillText,
                              stockInputBasis === wb && styles.miniPillTextActive,
                            ]}
                          >
                            {wb === 'net'
                              ? t('netGross.netLabel', { defaultValue: 'Net' })
                              : t('netGross.grossTareLabel', { defaultValue: 'Gross (Tare)' })}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  {stockInputBasis === 'gross' && (
                    <View style={styles.tareRow}>
                      <Text style={styles.netGrossMiniLabel}>
                        {t('netGross.tareWeightLabel', { defaultValue: 'Tare' })} ({unit}):
                      </Text>
                      <TextInput
                        value={tareWeight}
                        onChangeText={setTareWeight}
                        keyboardType="decimal-pad"
                        placeholder="0"
                        placeholderTextColor={Colors.neutral.textTertiary}
                        style={styles.tareMiniInput}
                      />
                      <Text style={styles.netCalculatedHint}>
                        → {t('netGross.netShort', { defaultValue: 'Net' })}:{' '}
                        {
                          calculateNetQuantity(
                            parseFloat(initialStock.replace(',', '.')) || 0,
                            'gross',
                            parseFloat(tareWeight.replace(',', '.')) || 0,
                          ).netQuantity
                        }{' '}
                        {unit}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </View>

            {/* Storage Area & Shelf Life */}
            <View style={styles.formRow}>
              <View style={[styles.formCol, { flex: 1 }]}>
                <Text style={styles.label} numberOfLines={1}>
                  {t('inventory.storageArea')}
                </Text>
                <TextInput
                  value={storageArea}
                  onChangeText={setStorageArea}
                  placeholder={t('itemModal.zoneLabel')}
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>

              <View style={[styles.formCol, { flex: 1 }]}>
                <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {isDe ? 'MHD (Tage)' : 'Shelf Life (Days)'}
                </Text>
                <TextInput
                  value={shelfLifeDays}
                  onChangeText={setShelfLifeDays}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.input}
                />
              </View>
            </View>

            {/* Barcode */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Barcode / EAN</Text>
              <TextInput
                value={barcode}
                onChangeText={setBarcode}
                placeholder="z. B. 8935001234567"
                placeholderTextColor={Colors.neutral.textTertiary}
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                style={styles.input}
              />
            </View>
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.actionsRow}>
            <Button
              label={t('common.cancel')}
              variant="outline"
              size="md"
              disabled={submitting}
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <Button
              label={
                submitting
                  ? t('inventory.savingItem')
                  : isEdit
                  ? t('itemModal.saveChanges')
                  : t('itemModal.createItem')
              }
              variant="primary"
              size="md"
              loading={submitting}
              disabled={submitting}
              onPress={handleSave}
              style={{ flex: 2 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: Colors.neutral.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    maxHeight: '92%',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    overflow: 'hidden',
    ...Shadows.modal,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  headerTitleCol: {
    flex: 1,
    paddingRight: Spacing.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: Spacing.xs,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.borderLight,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.critical.subtle,
    borderColor: Colors.critical.light,
    borderWidth: 1,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  errorText: {
    fontSize: 13,
    color: Colors.critical.dark,
    flex: 1,
  },
  formScroll: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  formRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  formCol: {
    gap: Spacing.xxs,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  labelWithActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  addGroupInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
  },
  addGroupInlineText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  newGroupCard: {
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.brand.light,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    gap: Spacing.xs,
  },
  newGroupCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  newGroupCardSub: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginTop: 2,
  },
  typeToggleChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    backgroundColor: Colors.neutral.surface,
  },
  typeToggleChipActive: {
    borderColor: Colors.brand.primary,
    backgroundColor: Colors.brand.subtle,
  },
  typeToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  typeToggleTextActive: {
    color: Colors.brand.dark,
    fontWeight: '700',
  },
  newGroupInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 2,
  },
  createGroupConfirmBtn: {
    height: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.brand.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createGroupConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  input: {
    height: 44,
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 14,
    color: Colors.neutral.textPrimary,
  },
  inputDisabled: {
    backgroundColor: Colors.neutral.borderLight,
    color: Colors.neutral.textSecondary,
  },
  unitChipsRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    paddingVertical: Spacing.xxs,
  },
  unitChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    backgroundColor: Colors.neutral.card,
  },
  unitChipActive: {
    borderColor: Colors.brand.primary,
    backgroundColor: Colors.brand.subtle,
  },
  groupChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unitChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  unitChipTextActive: {
    color: Colors.brand.dark,
    fontWeight: '700',
  },
  addUnitChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.brand.primary,
    backgroundColor: Colors.brand.subtle,
  },
  addUnitChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
    backgroundColor: Colors.neutral.surface,
  },
  netGrossPanel: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: Radius.lg,
    padding: Spacing.sm + 2,
    gap: Spacing.xs,
  },
  netGrossHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  netGrossHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065f46',
  },
  netGrossToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  netGrossMiniLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  miniPillGroup: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderRadius: Radius.full,
    padding: 2,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    gap: 2,
  },
  miniPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  miniPillActive: {
    backgroundColor: Colors.brand.primary,
  },
  miniPillActiveAmber: {
    backgroundColor: '#f59e0b',
  },
  miniPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  miniPillTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  miniPillTextActiveAmber: {
    color: '#ffffff',
    fontWeight: '700',
  },
  netCalculatedHint: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  tareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 2,
  },
  tareMiniInput: {
    width: 68,
    height: 32,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 8,
    fontSize: 12,
    color: Colors.neutral.textPrimary,
  },
  vatRatesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    flex: 1,
  },
  vatRateChip: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  customVatInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 2,
  },
  vatMiniInput: {
    width: 68,
    height: 34,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#86efac',
    borderRadius: Radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 0,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  saveVatBtn: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: Radius.sm,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveVatBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
});
