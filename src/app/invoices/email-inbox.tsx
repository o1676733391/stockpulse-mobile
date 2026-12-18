import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { VectorIcon } from '@/components/ui/icons';
import { TopBar } from '@/components/ui/top-bar';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/i18n/I18nContext';
import { inboundEmailService } from '@/services/inboundEmailService';
import { InboundEmailConfig, InboundEmailMessage } from '@/types/inboundEmail';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SupplierEmailInboxScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { role } = useAuth();
  const { t, formatCurrency } = useI18n();

  const canManage =
    (role as string) === 'admin' ||
    (role as string) === 'superadmin' ||
    (role as string) === 'manager';

  const [config, setConfig] = useState<InboundEmailConfig | null>(null);
  const [messages, setMessages] = useState<InboundEmailMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'supplier_invoice' | 'delivery_note'>('all');

  const [editingEmail, setEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [simulating, setSimulating] = useState<'supplier_invoice' | 'delivery_note' | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [cfg, msgs] = await Promise.all([
        inboundEmailService.getConfig(),
        inboundEmailService.getMessages(),
      ]);
      setConfig(cfg);
      setEmailInput(cfg.inboundEmail);
      setMessages(msgs);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const handleSaveEmail = async () => {
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      Alert.alert(
        t('inboundEmail.invalidEmailTitle', { defaultValue: 'Invalid Email Address' }),
        t('inboundEmail.invalidEmailDesc', {
          defaultValue: 'Please enter a valid supplier intake email (e.g. invoice@test2.com).',
        }),
      );
      return;
    }

    try {
      setSavingConfig(true);
      const updated = await inboundEmailService.updateConfig({ inboundEmail: trimmed });
      setConfig(updated);
      setEmailInput(updated.inboundEmail);
      setEditingEmail(false);
      Alert.alert(
        t('common.changesSaved', { defaultValue: 'Saved' }),
        t('inboundEmail.emailUpdatedMsg', {
          email: updated.inboundEmail,
          defaultValue: `Suppliers can now send invoices and delivery notes directly to ${updated.inboundEmail}.`,
        }),
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleSetting = async (
    key: 'autoCountDeliveryReceipts' | 'alwaysUseNetAmount' | 'enabled',
    val: boolean,
  ) => {
    if (!config) return;
    const updated = await inboundEmailService.updateConfig({ [key]: val });
    setConfig(updated);
  };

  const handleShareAddress = async () => {
    if (!config) return;
    try {
      await Share.share({
        title: t('inboundEmail.shareTitle', { defaultValue: 'StockPulse Supplier Invoice Email' }),
        message: t('inboundEmail.shareMessage', {
          email: config.inboundEmail,
          defaultValue: `Please send all invoices and delivery notes directly to: ${config.inboundEmail}`,
        }),
      });
    } catch {
      // dismissed
    }
  };

  const handleSimulate = async (type: 'supplier_invoice' | 'delivery_note') => {
    try {
      setSimulating(type);
      const created = await inboundEmailService.simulateIncomingEmail({
        documentType: type,
        amountBasis: 'gross',
        vatRate: config?.defaultVatRate ?? 7,
      });
      const updatedMsgs = await inboundEmailService.getMessages();
      setMessages(updatedMsgs);

      Alert.alert(
        type === 'delivery_note'
          ? t('inboundEmail.testDeliverySuccessTitle', { defaultValue: 'Delivery Note Received & Counted' })
          : t('inboundEmail.testInvoiceSuccessTitle', { defaultValue: 'Supplier Invoice Received' }),
        type === 'delivery_note'
          ? t('inboundEmail.testDeliverySuccessDesc', {
              email: created.recipientEmail,
              count: created.items.length,
              net: formatCurrency(created.netAmount),
              defaultValue: `Received at ${created.recipientEmail}. ${created.items.length} items automatically counted into inventory at Net (${formatCurrency(created.netAmount)}).`,
            })
          : t('inboundEmail.testInvoiceSuccessDesc', {
              email: created.recipientEmail,
              net: formatCurrency(created.netAmount),
              defaultValue: `Received at ${created.recipientEmail}. Converted Gross → Net (${formatCurrency(created.netAmount)}) and added to Invoices.`,
            }),
      );
    } finally {
      setSimulating(null);
    }
  };

  const filteredMessages = messages.filter((m) =>
    filter === 'all' ? true : m.documentType === filter,
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}
    >
      <TopBar
        title={t('inboundEmail.title', { defaultValue: 'Direct Supplier Email' })}
        subtitle={t('inboundEmail.subtitle', {
          defaultValue: 'Receive invoices & delivery notes directly in the app',
        })}
        showBack
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[Colors.brand.primary]}
            tintColor={Colors.brand.primary}
          />
        }
      >
        {/* ── Dedicated Direct Email Card ── */}
        <Card style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.mailIconCircle}>
              <VectorIcon name="Mail" size={22} color={Colors.brand.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>
                {t('inboundEmail.addressCardTitle', { defaultValue: 'Supplier Inbox Address' })}
              </Text>
              <Text style={styles.heroSub}>
                {t('inboundEmail.addressCardSub', {
                  defaultValue: 'Suppliers email PDF invoices & delivery notes here to import automatically.',
                })}
              </Text>
            </View>
            <Badge variant={config?.enabled !== false ? 'green' : 'gray'}>
              {config?.enabled !== false
                ? t('common.active', { defaultValue: 'Active' })
                : t('common.paused', { defaultValue: 'Paused' })}
            </Badge>
          </View>

          {editingEmail ? (
            <View style={styles.editEmailBox}>
              <TextInput
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="invoice@test2.com"
                placeholderTextColor={Colors.neutral.textTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.emailInput}
              />
              <View style={styles.editEmailActions}>
                <Pressable
                  onPress={() => {
                    setEmailInput(config?.inboundEmail || 'invoice@test2.com');
                    setEditingEmail(false);
                  }}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryBtnText}>{t('common.cancel')}</Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveEmail}
                  disabled={savingConfig}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>
                    {savingConfig ? t('common.loading') : t('common.save')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.addressPillBox}>
              <Text selectable style={styles.addressText}>
                {config?.inboundEmail || 'invoice@test2.com'}
              </Text>
              <View style={styles.addressActions}>
                <Pressable onPress={handleShareAddress} style={styles.actionChip}>
                  <VectorIcon name="Share2" size={14} color={Colors.brand.primary} />
                  <Text style={styles.actionChipText}>
                    {t('inboundEmail.shareBtn', { defaultValue: 'Share' })}
                  </Text>
                </Pressable>
                {canManage && (
                  <Pressable onPress={() => setEditingEmail(true)} style={styles.actionChip}>
                    <VectorIcon name="Pencil" size={14} color={Colors.neutral.textSecondary} />
                    <Text style={[styles.actionChipText, { color: Colors.neutral.textSecondary }]}>
                      {t('common.edit', { defaultValue: 'Edit' })}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}

          {/* Automation Rules */}
          <View style={styles.rulesList}>
            <View style={styles.ruleRow}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.ruleTitle}>
                  {t('inboundEmail.autoCountRuleTitle', {
                    defaultValue: 'Auto-count delivery notes into inventory',
                  })}
                </Text>
                <Text style={styles.ruleSub}>
                  {t('inboundEmail.autoCountRuleSub', {
                    defaultValue: 'Delivered items sent via email are automatically counted into stock.',
                  })}
                </Text>
              </View>
              <Switch
                value={config?.autoCountDeliveryReceipts !== false}
                onValueChange={(v) => handleToggleSetting('autoCountDeliveryReceipts', v)}
                trackColor={{ false: '#cbd5e1', true: '#86efac' }}
                thumbColor={config?.autoCountDeliveryReceipts !== false ? Colors.brand.primary : '#f8fafc'}
              />
            </View>

            <View style={[styles.ruleRow, styles.ruleRowBorder]}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.ruleTitle}>
                  {t('inboundEmail.netOnlyRuleTitle', {
                    defaultValue: 'Always calculate Net inventory amounts',
                  })}
                </Text>
                <Text style={styles.ruleSub}>
                  {t('inboundEmail.netOnlyRuleSub', {
                    defaultValue: 'Automatically detects Net vs Gross and deducts VAT before updating inventory.',
                  })}
                </Text>
              </View>
              <Switch
                value={config?.alwaysUseNetAmount !== false}
                onValueChange={(v) => handleToggleSetting('alwaysUseNetAmount', v)}
                trackColor={{ false: '#cbd5e1', true: '#86efac' }}
                thumbColor={config?.alwaysUseNetAmount !== false ? Colors.brand.primary : '#f8fafc'}
              />
            </View>
          </View>

          {/* Webhook forwarding hint for custom domain (e.g. invoice@test2.com) */}
          <View style={styles.webhookBox}>
            <View style={styles.webhookTitleRow}>
              <VectorIcon name="Globe" size={13} color={Colors.info.main} />
              <Text style={styles.webhookTitle}>
                {t('inboundEmail.webhookEndpointLabel', { defaultValue: 'Email Forwarding Webhook' })}
              </Text>
            </View>
            <Text selectable style={styles.webhookUrlText}>
              {config?.webhookUrl ||
                'https://stockpulse-backend-staging-847107251833.europe-west3.run.app/api/v1/inbound-email/webhook'}
            </Text>
          </View>
        </Card>

        {/* ── Quick Test Direct Email Actions ── */}
        <Card style={styles.testCard}>
          <Text style={styles.sectionTitle}>
            {t('inboundEmail.testReceiveTitle', { defaultValue: 'Test Direct Email Reception' })}
          </Text>
          <Text style={styles.testSub}>
            {t('inboundEmail.testReceiveSub', {
              email: config?.inboundEmail || 'invoice@test2.com',
              defaultValue: `Simulate a supplier sending a Gross document to ${config?.inboundEmail || 'invoice@test2.com'} to verify Net conversion & auto-counting.`,
            })}
          </Text>
          <View style={styles.testButtonsRow}>
            <Pressable
              onPress={() => handleSimulate('delivery_note')}
              disabled={!!simulating}
              style={styles.testBtnPrimary}
            >
              {simulating === 'delivery_note' ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <VectorIcon name="Truck" size={14} color="#ffffff" />
                  <Text style={styles.testBtnPrimaryText}>
                    {t('inboundEmail.testDeliveryNoteBtn', { defaultValue: 'Test Delivery Note' })}
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={() => handleSimulate('supplier_invoice')}
              disabled={!!simulating}
              style={styles.testBtnOutline}
            >
              {simulating === 'supplier_invoice' ? (
                <ActivityIndicator size="small" color={Colors.brand.primary} />
              ) : (
                <>
                  <VectorIcon name="FileText" size={14} color={Colors.brand.primary} />
                  <Text style={styles.testBtnOutlineText}>
                    {t('inboundEmail.testInvoiceBtn', { defaultValue: 'Test Invoice' })}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </Card>

        {/* ── Filter Tabs ── */}
        <View style={styles.filterRow}>
          {(
            [
              { id: 'all', label: t('common.all', { defaultValue: 'All' }) },
              {
                id: 'delivery_note',
                label: t('deliveryNotes.title', { defaultValue: 'Delivery Notes' }),
              },
              {
                id: 'supplier_invoice',
                label: t('invoices.supplierInvoices', { defaultValue: 'Invoices' }),
              },
            ] as const
          ).map((tab) => (
            <Pressable
              key={tab.id}
              onPress={() => setFilter(tab.id)}
              style={[styles.filterPill, filter === tab.id && styles.filterPillActive]}
            >
              <Text
                style={[styles.filterPillText, filter === tab.id && styles.filterPillTextActive]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* ── Received Emails List ── */}
        {loading && !refreshing ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={Colors.brand.primary} />
          </View>
        ) : filteredMessages.length === 0 ? (
          <Card style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <VectorIcon name="Mail" size={26} color={Colors.neutral.textTertiary} />
            </View>
            <Text style={styles.emptyTitle}>
              {t('inboundEmail.emptyTitle', { defaultValue: 'No Supplier Emails Received Yet' })}
            </Text>
            <Text style={styles.emptySub}>
              {t('inboundEmail.emptySub', {
                email: config?.inboundEmail || 'invoice@test2.com',
                defaultValue: `Share ${config?.inboundEmail || 'invoice@test2.com'} with your suppliers. Invoices and delivery notes arrive here automatically.`,
              })}
            </Text>
          </Card>
        ) : (
          filteredMessages.map((msg) => {
            const isDelivery = msg.documentType === 'delivery_note';
            return (
              <Card
                key={msg.id}
                style={styles.msgCard}
                onPress={() =>
                  router.push((isDelivery ? '/delivery-notes' : '/invoices') as any)
                }
              >
                <View style={styles.msgHeader}>
                  <Badge variant={isDelivery ? 'green' : 'blue'}>
                    {isDelivery
                      ? t('deliveryNotes.title', { defaultValue: 'Delivery Note' })
                      : t('invoices.supplierInvoices', { defaultValue: 'Supplier Invoice' })}
                  </Badge>
                  <Text style={styles.msgDate}>{msg.receivedAt.slice(0, 10)}</Text>
                </View>

                <Text style={styles.msgSubject} numberOfLines={2}>
                  {msg.subject}
                </Text>
                <Text style={styles.msgMeta}>
                  {msg.supplierName} ({msg.senderEmail}) → {msg.recipientEmail}
                </Text>

                <View style={styles.msgBadgesRow}>
                  <View style={styles.netPill}>
                    <VectorIcon name="ShieldCheck" size={12} color="#047857" />
                    <Text style={styles.netPillText}>
                      {msg.amountBasis === 'gross'
                        ? t('netGross.convertedGrossToNet', {
                            vat: msg.vatRate,
                            defaultValue: `Gross → Net (${msg.vatRate}% VAT)`,
                          })
                        : t('netGross.netDetected', { defaultValue: 'Net' })}
                      : {formatCurrency(msg.netAmount)}
                    </Text>
                  </View>

                  {msg.inventoryAutoCounted && (
                    <View style={styles.countedPill}>
                      <VectorIcon name="CheckCircle2" size={12} color="#15803d" />
                      <Text style={styles.countedPillText}>
                        {t('inboundEmail.countedInInventory', {
                          count: msg.countedItemsCount || msg.items.length,
                          defaultValue: `${msg.countedItemsCount || msg.items.length} counted in stock`,
                        })}
                      </Text>
                    </View>
                  )}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  heroCard: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  mailIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    backgroundColor: Colors.brand.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    ...Typography.titleMedium,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  heroSub: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  addressPillBox: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#86efac',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  addressText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#065f46',
  },
  addressActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ffffff',
    paddingHorizontal: Spacing.sm + 4,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  editEmailBox: {
    gap: Spacing.sm,
  },
  emailInput: {
    borderWidth: 1,
    borderColor: Colors.brand.primary,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    backgroundColor: '#ffffff',
    fontSize: 15,
    color: Colors.neutral.textPrimary,
  },
  editEmailActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm + 2,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  primaryBtn: {
    flex: 1.5,
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm + 2,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  rulesList: {
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ruleRowBorder: {
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
    paddingTop: Spacing.sm,
  },
  ruleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  ruleSub: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  webhookBox: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    gap: 3,
  },
  webhookTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  webhookTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1e40af',
  },
  webhookUrlText: {
    fontSize: 11,
    color: '#1e3a8a',
  },
  testCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.titleSmall,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  testSub: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    lineHeight: 17,
  },
  testButtonsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: 2,
  },
  testBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm + 2,
  },
  testBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  testBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: Colors.brand.primary,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm + 2,
  },
  testBtnOutlineText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  filterPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  filterPillActive: {
    backgroundColor: '#dcfce7',
    borderColor: '#86efac',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  filterPillTextActive: {
    color: Colors.brand.primary,
    fontWeight: '700',
  },
  centerBox: {
    paddingVertical: Spacing.xl,
    alignItems: 'center',
  },
  emptyCard: {
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.neutral.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  msgCard: {
    padding: Spacing.md,
    gap: 6,
  },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  msgDate: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
  },
  msgSubject: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  msgMeta: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
  },
  msgBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  netPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  netPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  countedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  countedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803d',
  },
});
