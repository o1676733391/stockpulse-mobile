import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { VectorIcon } from '@/components/ui/icons';
import { PermissionRestrictedModal } from '@/components/ui/permission-restricted-modal';
import { SectionHeader } from '@/components/ui/section-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TopBar } from '@/components/ui/top-bar';
import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { SUPPORTED_CURRENCIES, SupportedCurrency, getCurrencySymbol } from '@/i18n/formatters';
import { useI18n } from '@/i18n/I18nContext';
import { inboundEmailService } from '@/services/inboundEmailService';
import { settingsService } from '@/services/settingsService';
import { vatSettingsService } from '@/services/vatSettingsService';
import { StoreOption, StoreSettings } from '@/types/settings';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function StoreSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, role, refreshUser } = useAuth();
  const { t, metadata, language, currency: activeCurrency, setCurrency: setGlobalCurrency } = useI18n();
  const isDe = language === 'de';

  const canEditStore =
    (role as string) === 'admin' ||
    (role as string) === 'superadmin' ||
    (role as string) === 'manager';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [store, setStore] = useState<StoreSettings | null>(null);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [inboundEmailAddress, setInboundEmailAddress] = useState('invoice@test2.com');

  const [bbdDays, setBbdDays] = useState(7);
  const [countFreq, setCountFreq] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily');
  const [units, setUnits] = useState<'Metric' | 'Imperial'>('Metric');
  const [selectedCurrency, setSelectedCurrency] = useState<SupportedCurrency>(activeCurrency);
  const [defaultVatRate, setDefaultVatRate] = useState<number>(() =>
    vatSettingsService.getDefaultRate(activeCurrency)
  );
  const [customVatRates, setCustomVatRates] = useState<number[]>([]);
  const [customVatInput, setCustomVatInput] = useState('');
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [permissionErrorMessage, setPermissionErrorMessage] = useState<string | null>(null);

  const loadStoreData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [storeData, storeOptions, emailCfg] = await Promise.all([
        settingsService.getStoreSettings(),
        settingsService.getAvailableStores(),
        inboundEmailService.getConfig().catch(() => null),
      ]);
      if (emailCfg?.inboundEmail) {
        setInboundEmailAddress(emailCfg.inboundEmail);
      }
      setStore(storeData);
      setStores(storeOptions);
      const resolvedCurr = (storeData.currency || activeCurrency || 'CHF').toUpperCase() as SupportedCurrency;
      setSelectedCurrency(resolvedCurr);
      const vatCfg = await vatSettingsService.load(resolvedCurr);
      setDefaultVatRate(vatSettingsService.getDefaultRate(resolvedCurr));
      setCustomVatRates(vatCfg.customRates);
      setBbdDays(storeData.bbdAlertDays);
      setCountFreq(
        storeData.countSchedule === 'daily'
          ? 'Daily'
          : storeData.countSchedule === 'weekly'
          ? 'Weekly'
          : 'Monthly'
      );
      setUnits(storeData.defaultUnits === 'imperial' ? 'Imperial' : 'Metric');
    } catch (err: any) {
      setError(err?.message || 'Failed to load store settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStoreData();
    const unsubVat = vatSettingsService.subscribe((cfg) => {
      setDefaultVatRate(cfg.defaultVatRate);
      setCustomVatRates(cfg.customRates);
    });
    return () => unsubVat();
  }, []);

  const handleSelectCurrency = async (code: SupportedCurrency) => {
    setSelectedCurrency(code);
    setGlobalCurrency(code);
    setStore((prev) =>
      prev
        ? { ...prev, currency: code, currencySymbol: getCurrencySymbol(code) }
        : prev
    );
    // Persist immediately so currency change takes effect across all screens even without tapping Save
    try {
      await settingsService.updateStoreSettings({ currency: code });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2000);
    } catch {
      // Already applied locally via i18n/SecureStore
    }
  };

  const handleSelectDefaultVat = async (rate: number) => {
    await vatSettingsService.setDefaultVatRate(rate);
    setDefaultVatRate(rate);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleAddCustomVat = async () => {
    const parsed = parseFloat(customVatInput.replace(',', '.'));
    if (isNaN(parsed) || parsed < 0 || parsed > 50) {
      Alert.alert(
        isDe ? 'Ungültiger MwSt.-Satz' : 'Invalid VAT Rate',
        isDe
          ? 'Bitte geben Sie einen gültigen Prozentsatz zwischen 0 und 50 ein (z. B. 2.6 oder 8.1).'
          : 'Please enter a valid VAT percentage between 0 and 50 (e.g. 2.6 or 8.1).'
      );
      return;
    }
    const updated = await vatSettingsService.addCustomVatRate(parsed);
    setDefaultVatRate(updated.defaultVatRate);
    setCustomVatRates(updated.customRates);
    setCustomVatInput('');
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleRemoveCustomVat = async (rate: number) => {
    const updated = await vatSettingsService.removeCustomVatRate(rate);
    setCustomVatRates(updated.customRates);
  };

  const handleSwitchStore = async (storeId: string) => {
    try {
      setLoading(true);
      const updated = await settingsService.switchStore(storeId);
      setStore(updated);
      setBbdDays(updated.bbdAlertDays);
      setCountFreq(
        updated.countSchedule === 'daily'
          ? 'Daily'
          : updated.countSchedule === 'weekly'
          ? 'Weekly'
          : 'Monthly'
      );
      setUnits(updated.defaultUnits === 'imperial' ? 'Imperial' : 'Metric');
      await refreshUser();
      setShowStoreModal(false);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to switch active store');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!store) return;

    if (!canEditStore) {
      setPermissionErrorMessage(
        t('settings.permissionDeniedMessage', {
          role: role || 'auditor',
          defaultValue: `User role '${role || 'auditor'}' lacks the required role: [admin, superadmin, manager] to modify store settings.`,
        })
      );
      setShowPermissionModal(true);
      return;
    }

    try {
      setSaving(true);
      const updated = await settingsService.updateStoreSettings({
        name: store.name,
        address: store.address,
        currency: selectedCurrency,
        timezone: store.timezone,
        bbdAlertDays: bbdDays,
        countSchedule: countFreq.toLowerCase() as any,
        defaultUnits: units.toLowerCase() as any,
      });
      setStore(updated);
      await refreshUser();
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err: any) {
      const msg = err?.message || 'Failed to update store settings';
      if (
        msg.toLowerCase().includes('lacks the required role') ||
        msg.toLowerCase().includes('forbidden') ||
        err?.status === 403
      ) {
        setPermissionErrorMessage(msg);
        setShowPermissionModal(true);
      } else {
        Alert.alert('Save Failed', msg);
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading && !store) {
    return (
      <View style={[styles.screen, { backgroundColor: Colors.neutral.surface, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={Colors.brand.primary} />
        <Text style={[{ marginTop: 12 }, Typography.body]}>
          {t('common.loading')}
        </Text>
      </View>
    );
  }

  if (error && !store) {
    return (
      <View style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}>
        <TopBar title={t('settings.items.storeConfig')} showBack />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <VectorIcon name="AlertCircle" size={48} color={Colors.critical.main} />
          <Text style={[Typography.cardTitle, { fontSize: 18, marginTop: 16 }]}>
            Failed to Load Store Settings
          </Text>
          <Text style={[Typography.bodySecondary, { textAlign: 'center', marginTop: 8 }]}>
            {error}
          </Text>
          <Pressable
            onPress={loadStoreData}
            style={{
              marginTop: 20,
              backgroundColor: Colors.brand.primary,
              paddingHorizontal: 24,
              paddingVertical: 12,
              borderRadius: Radius.md,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!store) return null;

  return (
    <View style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}>
      <TopBar title={t('settings.items.storeConfig')} showBack />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 120 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Active Store Switcher Card ── */}
        <Card style={styles.storeHeroCard}>
          <View style={styles.storeTopRow}>
            <View style={styles.storeIconBox}>
              <VectorIcon name="Store" size={22} color={Colors.brand.primary} />
            </View>

            <View style={styles.storeHeroInfo}>
              <Text style={styles.storeHeroTitle}>{store.name}</Text>
              <Text style={styles.storeHeroAddress}>{store.address}</Text>
            </View>
          </View>

          <Pressable
            onPress={() => setShowStoreModal(true)}
            style={({ pressed }) => [styles.switchStoreBtn, pressed && styles.pressed]}
          >
            <VectorIcon name="ArrowRightLeft" size={14} color={Colors.brand.dark} />
            <Text style={styles.switchStoreBtnText}>Switch Active Location</Text>
          </Pressable>
        </Card>

        {/* ── Read-Only Warning Banner for Restricted Roles ── */}
        {!canEditStore && (
          <View style={styles.readOnlyBanner}>
            <View style={styles.readOnlyIconBox}>
              <VectorIcon name="ShieldAlert" size={18} color={Colors.warning.dark} />
            </View>
            <View style={styles.readOnlyTextCol}>
              <Text style={styles.readOnlyTitle}>
                {t('settings.readOnlyBannerTitle', {
                  role: (role || 'auditor').toUpperCase(),
                  defaultValue: `Read-Only Access (${(role || 'auditor').toUpperCase()})`,
                })}
              </Text>
              <Text style={styles.readOnlySub}>
                {t('settings.readOnlyBannerSub', {
                  defaultValue:
                    'Your role permits inspection of store parameters. Saving updates requires Manager or Admin privileges.',
                })}
              </Text>
            </View>
          </View>
        )}

        {/* ── Localization & Regional Card ── */}
        <Card style={styles.formCard}>
          <SectionHeader title={t('settings.language.title')} />

          <View style={styles.controlGroup}>
            <View style={styles.fieldRowNoBorder}>
              <Text style={styles.fieldLabel}>
                {isDe ? 'Währung (Standard)' : 'Operating Currency'}
              </Text>
              <Text style={styles.fieldVal}>
                {selectedCurrency} ({getCurrencySymbol(selectedCurrency)})
              </Text>
            </View>
            <View style={styles.currencyPillsRow}>
              {SUPPORTED_CURRENCIES.map((c) => {
                const active = selectedCurrency === c.code;
                return (
                  <Pressable
                    key={c.code}
                    onPress={() => handleSelectCurrency(c.code)}
                    style={({ pressed }) => [
                      styles.currencyPill,
                      active && styles.currencyPillActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.currencyPillText,
                        active && styles.currencyPillTextActive,
                      ]}
                    >
                      {c.code === c.symbol ? c.code : `${c.code} (${c.symbol})`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.controlGroup}>
            <View style={styles.fieldRowNoBorder}>
              <Text style={styles.fieldLabel}>
                {isDe ? 'Standard-MwSt. / Steuersätze' : 'Default VAT / Tax Rates'}
              </Text>
              <Text style={styles.fieldVal}>{defaultVatRate}%</Text>
            </View>
            <View style={styles.currencyPillsRow}>
              {vatSettingsService.getAvailableRates(selectedCurrency).map((rate) => {
                const active = defaultVatRate === rate;
                const isCustom = customVatRates.includes(rate);
                return (
                  <Pressable
                    key={String(rate)}
                    onPress={() => handleSelectDefaultVat(rate)}
                    onLongPress={isCustom ? () => handleRemoveCustomVat(rate) : undefined}
                    style={({ pressed }) => [
                      styles.currencyPill,
                      active && styles.currencyPillActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.currencyPillText,
                        active && styles.currencyPillTextActive,
                      ]}
                    >
                      {rate}%
                    </Text>
                    {isCustom && (
                      <Pressable
                        onPress={() => handleRemoveCustomVat(rate)}
                        hitSlop={6}
                        style={{ marginLeft: 4 }}
                      >
                        <VectorIcon
                          name="X"
                          size={11}
                          color={active ? '#ffffff' : Colors.neutral.textTertiary}
                        />
                      </Pressable>
                    )}
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.customVatRow}>
              <TextInput
                value={customVatInput}
                onChangeText={setCustomVatInput}
                placeholder={isDe ? 'Eigener MwSt.-Satz % (z. B. 2.6, 8.1)' : 'Custom VAT % (e.g. 2.6, 8.1)'}
                placeholderTextColor={Colors.neutral.textTertiary}
                keyboardType="decimal-pad"
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                returnKeyType="done"
                onSubmitEditing={handleAddCustomVat}
                style={styles.customVatInput}
              />
              <Pressable
                onPress={handleAddCustomVat}
                style={({ pressed }) => [styles.customVatAddBtn, pressed && styles.pressed]}
              >
                <VectorIcon name="Plus" size={14} color="#ffffff" />
                <Text style={styles.customVatAddBtnText}>
                  {isDe ? 'Setzen' : 'Set'}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => router.push('/settings/language' as any)}
            style={styles.fieldRow}
          >
            <Text style={styles.fieldLabel}>{t('settings.items.language')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={styles.fieldVal}>{metadata.flag} {metadata.nativeName}</Text>
              <VectorIcon name="ChevronRight" size={14} color={Colors.neutral.textTertiary} />
            </View>
          </Pressable>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Time Zone</Text>
            <Text style={styles.fieldVal}>{store.timezone}</Text>
          </View>
        </Card>

        {/* ── Inventory Operational Rules Card ── */}
        <Card style={styles.formCard}>
          <SectionHeader title={t('settings.groups.storeOperations')} />

          {/* Count Audit Schedule */}
          <View style={styles.controlGroup}>
            <Text style={styles.controlLabel}>{t('navigation.stockCount')}</Text>
            <SegmentedControl
              options={['Daily', 'Weekly', 'Monthly']}
              value={countFreq}
              onChange={(val) => setCountFreq(val as any)}
            />
          </View>

          {/* Units System */}
          <View style={styles.controlGroup}>
            <Text style={styles.controlLabel}>{t('common.unit')}</Text>
            <SegmentedControl
              options={['Metric', 'Imperial']}
              value={units}
              onChange={(val) => setUnits(val as any)}
            />
          </View>

          {/* BBD Alert Threshold Stepper */}
          <View style={styles.bbdThresholdBox}>
            <View style={styles.bbdTextCol}>
              <Text style={styles.bbdTitle}>{t('settings.items.bbdRules')}</Text>
              <Text style={styles.bbdSub}>
                {t('inventory.shelfLife', { days: bbdDays })}
              </Text>
            </View>

            <View style={styles.stepperBox}>
              <Pressable
                onPress={() => setBbdDays((d) => Math.max(1, d - 1))}
                style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
              >
                <VectorIcon name="Minus" size={14} color={Colors.neutral.textPrimary} />
              </Pressable>

              <Text style={styles.stepperText}>{bbdDays}d</Text>

              <Pressable
                onPress={() => setBbdDays((d) => Math.min(30, d + 1))}
                style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
              >
                <VectorIcon name="Plus" size={14} color={Colors.neutral.textPrimary} />
              </Pressable>
            </View>
          </View>
        </Card>

        {/* ── Direct Supplier Email & Net Valuation Card ── */}
        <Card
          style={styles.formCard}
          onPress={() => router.push('/invoices/email-inbox' as any)}
        >
          <SectionHeader
            title={t('inboundEmail.title', { defaultValue: 'Direct Supplier Email' })}
          />
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>
              {t('inboundEmail.addressCardTitle', { defaultValue: 'Supplier Inbox Address' })}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={[styles.fieldVal, { color: Colors.brand.primary }]}>
                {inboundEmailAddress}
              </Text>
              <VectorIcon name="ChevronRight" size={15} color={Colors.brand.primary} />
            </View>
          </View>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>
              {t('netGross.inventoryValuationBasis', { defaultValue: 'Inventory Amount Basis' })}
            </Text>
            <Badge variant="green">
              {t('netGross.alwaysNetBadge', { defaultValue: 'Always Net (excl. VAT)' })}
            </Badge>
          </View>
        </Card>
      </ScrollView>

      {/* ── Fixed Bottom Save Bar ── */}
      <View
        style={[
          styles.fixedBottom,
          {
            paddingBottom: insets.bottom > 0 ? insets.bottom + Spacing.xs : Spacing.md,
          },
        ]}
      >
        {savedSuccess && (
          <View style={styles.savedBanner}>
            <VectorIcon name="Check" size={14} color={Colors.brand.dark} />
            <Text style={styles.savedBannerText}>{t('common.changesSaved')}</Text>
          </View>
        )}

        <Pressable
          onPress={handleSave}
          style={({ pressed }) => [
            styles.saveBtn,
            !canEditStore && styles.saveBtnRestricted,
            pressed && styles.pressed,
          ]}
        >
          {!canEditStore && (
            <View style={{ marginRight: 6 }}>
              <VectorIcon name="Lock" size={14} color="#ffffff" />
            </View>
          )}
          <Text style={styles.saveBtnText}>
            {!canEditStore
              ? t('settings.restrictedSave', { defaultValue: 'Restricted (Read-Only)' })
              : t('common.save')}
          </Text>
        </Pressable>
      </View>

      {/* ── Switch Location Modal ── */}
      <Modal
        visible={showStoreModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowStoreModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalGrabber} />

            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Select Active Location</Text>
              <Pressable
                onPress={() => setShowStoreModal(false)}
                style={styles.closeBtn}
              >
                <VectorIcon name="X" size={18} color={Colors.neutral.textTertiary} />
              </Pressable>
            </View>

            <View style={styles.storesList}>
              {stores.map((s) => {
                const isActive = s.id === store.id;

                return (
                  <Pressable
                    key={s.id}
                    onPress={() => handleSwitchStore(s.id)}
                    style={[
                      styles.storeOptionCard,
                      isActive && styles.storeOptionCardActive,
                    ]}
                  >
                    <View style={styles.storeOptionInfo}>
                      <Text style={styles.storeOptionName}>{s.name}</Text>
                      <Text style={styles.storeOptionAddress}>{s.address}</Text>
                    </View>

                    {isActive ? (
                      <Badge variant="green">{t('common.active')}</Badge>
                    ) : (
                      <VectorIcon name="ChevronRight" size={16} color={Colors.neutral.textTertiary} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Permission Restricted Modal Popup ── */}
      <PermissionRestrictedModal
        visible={showPermissionModal}
        onClose={() => setShowPermissionModal(false)}
        currentRole={role}
        requiredRoles={['admin', 'superadmin', 'manager']}
        message={permissionErrorMessage || undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  storeHeroCard: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  storeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  storeIconBox: {
    width: 46,
    height: 46,
    borderRadius: Radius.xl,
    backgroundColor: Colors.brand.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeHeroInfo: {
    flex: 1,
    gap: 2,
  },
  storeHeroTitle: {
    ...Typography.cardTitle,
    fontSize: 16,
  },
  storeHeroAddress: {
    fontSize: 12,
    color: Colors.neutral.textTertiary,
  },
  switchStoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.brand.subtle,
    borderColor: Colors.brand.light,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.sm,
  },
  switchStoreBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  formCard: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  fieldRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  currencyPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: 4,
  },
  currencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  currencyPillActive: {
    backgroundColor: Colors.brand.primary,
    borderColor: Colors.brand.primary,
  },
  currencyPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
  },
  currencyPillTextActive: {
    color: '#ffffff',
  },
  customVatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 6,
  },
  customVatInput: {
    flex: 1,
    height: 38,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm,
    fontSize: 13,
    color: Colors.neutral.textPrimary,
  },
  customVatAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: Radius.lg,
    backgroundColor: Colors.brand.primary,
  },
  customVatAddBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  fieldLabel: {
    fontSize: 12,
    color: Colors.neutral.textTertiary,
  },
  fieldVal: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  controlGroup: {
    gap: Spacing.xs,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  bbdThresholdBox: {
    backgroundColor: Colors.neutral.surface,
    borderColor: Colors.neutral.border,
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  bbdTextCol: {
    gap: 2,
  },
  bbdTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  bbdSub: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
    lineHeight: 15,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.xs,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.neutral.card,
    borderColor: Colors.neutral.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: {
    ...Typography.monoValue,
    fontSize: 18,
    minWidth: 50,
    textAlign: 'center',
    color: Colors.neutral.textPrimary,
  },
  fixedBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.neutral.card,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.xs,
    ...Shadows.elevated,
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.brand.subtle,
    borderRadius: Radius.lg,
    paddingVertical: 6,
  },
  savedBannerText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  saveBtn: {
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.xl,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.card,
  },
  saveBtnRestricted: {
    backgroundColor: Colors.neutral.textTertiary,
    flexDirection: 'row',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.warning.subtle,
    borderColor: Colors.warning.light,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  readOnlyIconBox: {
    width: 34,
    height: 34,
    borderRadius: Radius.md,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readOnlyTextCol: {
    flex: 1,
    gap: 2,
  },
  readOnlyTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.warning.dark,
  },
  readOnlySub: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    lineHeight: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Colors.neutral.card,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  modalGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.neutral.borderLight,
    alignSelf: 'center',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    ...Typography.cardTitle,
    fontSize: 16,
  },
  closeBtn: {
    padding: 4,
  },
  storesList: {
    gap: Spacing.sm,
  },
  storeOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: Radius.xl,
    backgroundColor: Colors.neutral.surface,
    borderColor: Colors.neutral.border,
    borderWidth: 1,
  },
  storeOptionCardActive: {
    borderColor: Colors.brand.primary,
    backgroundColor: Colors.brand.subtle,
  },
  storeOptionInfo: {
    flex: 1,
    gap: 2,
  },
  storeOptionName: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  storeOptionAddress: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
  },
  pressed: {
    opacity: 0.8,
  },
});
