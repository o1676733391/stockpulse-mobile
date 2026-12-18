import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { VectorIcon } from '@/components/ui/icons';
import { TopBar } from '@/components/ui/top-bar';
import { BadgeVariant, Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useI18n } from '@/i18n/I18nContext';
import { eventService } from '@/services/eventService';
import { CateringEvent, EventStatus } from '@/types/events';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  InputAccessoryView,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const GUESTS_KEYBOARD_ACCESSORY_ID = 'event-guests-keyboard-accessory';

export default function EventsListScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, formatCurrency } = useI18n();

  const [events, setEvents] = useState<CateringEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedTab, setSelectedTab] = useState<'all' | 'upcoming' | 'completed'>('upcoming');

  // New Event Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState('20 Mar 2026');
  const [newGuests, setNewGuests] = useState('50');
  const [newLocation, setNewLocation] = useState('Main Dining Room');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  const titleInputRef = useRef<TextInput>(null);
  const dateInputRef = useRef<TextInput>(null);
  const guestsInputRef = useRef<TextInput>(null);
  const locationInputRef = useRef<TextInput>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const fetchEvents = useCallback(async () => {
    try {
      setLoading(true);
      const data = await eventService.getEvents();
      setEvents(data);
    } catch {
      // safe fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchEvents();
  }, [fetchEvents]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (selectedTab === 'upcoming' && ev.status === 'completed') return false;
      if (selectedTab === 'completed' && ev.status !== 'completed') return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        ev.contactPerson.toLowerCase().includes(q)
      );
    });
  }, [events, selectedTab, search]);

  const metrics = useMemo(() => {
    const upcomingList = events.filter((e) => e.status !== 'completed');
    const totalGuests = upcomingList.reduce((sum, e) => sum + e.guestCount, 0);
    const shortageEvents = upcomingList.filter((e) => e.hasShortage).length;

    return {
      upcomingCount: upcomingList.length,
      totalGuests,
      shortageEvents,
    };
  }, [events]);

  const handleCreateQuickEvent = async () => {
    if (!newTitle.trim()) {
      Alert.alert('Required', 'Please enter an event title.');
      return;
    }

    try {
      await eventService.createEvent({
        title: newTitle.trim(),
        date: newDate,
        guestCount: parseInt(newGuests, 10) || 50,
        location: newLocation,
        menuItems: [
          {
            recipeId: 'r1',
            recipeName: 'Menu 1 — Chicken Plate',
            category: 'Main Course',
            portionCount: parseInt(newGuests, 10) || 50,
            costPerServing: 3.42,
          },
        ],
      });

      setShowCreateModal(false);
      setNewTitle('');
      fetchEvents();
      Alert.alert('Event Created', 'Event scheduled and ingredient demand calculated.');
    } catch {
      Alert.alert('Error', 'Unable to schedule event');
    }
  };

  const getStatusBadge = (status: EventStatus): { label: string; variant: BadgeVariant } => {
    switch (status) {
      case 'upcoming':
        return { label: 'Upcoming', variant: 'blue' };
      case 'in_prep':
        return { label: 'In Preparation', variant: 'amber' };
      case 'completed':
        return { label: 'Completed', variant: 'green' };
      case 'cancelled':
        return { label: 'Cancelled', variant: 'red' };
      default:
        return { label: status, variant: 'gray' };
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}>
      {/* ── TopBar ── */}
      <TopBar
        title={t('events.title', { defaultValue: 'Events & Catering' })}
        subtitle={t('events.subtitle', { defaultValue: 'Banquets, event prep & BOM demand forecasting' })}
        showBack
        right={
          <Pressable
            onPress={() => setShowCreateModal(true)}
            style={({ pressed }) => [styles.newBtn, pressed && styles.pressed]}
          >
            <VectorIcon name="Plus" size={14} color="#ffffff" strokeWidth={2.5} />
            <Text style={styles.newBtnText}>{t('events.plan', { defaultValue: 'Planen' })}</Text>
          </Pressable>
        }
      />

      {/* ── Tabs Navigation ── */}
      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabContent}>
          <Pressable
            onPress={() => setSelectedTab('upcoming')}
            style={[styles.tabItem, selectedTab === 'upcoming' && styles.tabItemActive]}
          >
            <Text style={[styles.tabText, selectedTab === 'upcoming' && styles.tabTextActive]}>
              {t('events.upcoming')} ({metrics.upcomingCount})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSelectedTab('all')}
            style={[styles.tabItem, selectedTab === 'all' && styles.tabItemActive]}
          >
            <Text style={[styles.tabText, selectedTab === 'all' && styles.tabTextActive]}>
              {t('events.allEvents')} ({events.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSelectedTab('completed')}
            style={[styles.tabItem, selectedTab === 'completed' && styles.tabItemActive]}
          >
            <Text style={[styles.tabText, selectedTab === 'completed' && styles.tabTextActive]}>
              {t('events.completed')} ({events.filter((e) => e.status === 'completed').length})
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 80 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[Colors.brand.primary]}
            tintColor={Colors.brand.primary}
          />
        }
      >
        {/* KPI Metrics */}
        <View style={styles.metricsGrid}>
          <Card style={styles.metricCard}>
            <Text style={styles.metricNum}>{loading ? '--' : metrics.upcomingCount}</Text>
            <Text style={styles.metricLabel}>Upcoming Events</Text>
          </Card>

          <Card style={styles.metricCard}>
            <Text style={[styles.metricNum, { color: Colors.brand.dark }]}>
              {loading ? '--' : metrics.totalGuests}
            </Text>
            <Text style={styles.metricLabel}>Total Guests</Text>
          </Card>

          <Card style={styles.metricCard}>
            <Text
              style={[
                styles.metricNum,
                { color: metrics.shortageEvents > 0 ? Colors.critical.main : Colors.neutral.textPrimary },
              ]}
            >
              {loading ? '--' : metrics.shortageEvents}
            </Text>
            <Text style={styles.metricLabel}>Shortage Alerts</Text>
          </Card>
        </View>

        {/* Search */}
        <View style={styles.searchWrapper}>
          <VectorIcon name="Search" size={16} color={Colors.neutral.textTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('events.searchPlaceholder', {
              defaultValue: 'Search events by title or location...',
            })}
            placeholderTextColor={Colors.neutral.textTertiary}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <VectorIcon name="X" size={16} color={Colors.neutral.textTertiary} />
            </Pressable>
          )}
        </View>

        {/* POQ Integration Promo Banner */}
        <Pressable
          onPress={() => router.push('/orders/poq' as any)}
          style={styles.poqBanner}
        >
          <View style={styles.poqIconBox}>
            <VectorIcon name="ShoppingCart" size={20} color={Colors.brand.primary} />
          </View>
          <View style={styles.poqInfo}>
            <Text style={styles.poqTitle}>Order Quantity Form (POQ)</Text>
            <Text style={styles.poqSub}>
              Order ingredients needed for upcoming events and weekly par levels
            </Text>
          </View>
          <VectorIcon name="ChevronRight" size={18} color={Colors.neutral.textTertiary} />
        </Pressable>

        {loading && !refreshing && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={Colors.brand.primary} />
            <Text style={styles.loadingText}>{t('common.loading')}</Text>
          </View>
        )}

        {/* Empty State */}
        {!loading && filteredEvents.length === 0 && (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconCircle}>
              <VectorIcon name="Calendar" size={28} color={Colors.neutral.textTertiary} />
            </View>
            <Text style={styles.emptyTitle}>
              {t('events.emptyState', { defaultValue: 'No Events Scheduled' })}
            </Text>
            <Text style={styles.emptySub}>
              {t('events.emptyStateDesc', {
                defaultValue: 'Plan catering events and banquets to automatically calculate ingredient prep needs.',
              })}
            </Text>
            <Pressable
              onPress={() => setShowCreateModal(true)}
              style={styles.emptyActionBtn}
            >
              <Text style={styles.emptyActionBtnText}>+ Plan New Event</Text>
            </Pressable>
          </View>
        )}

        {/* Event Cards */}
        {filteredEvents.map((ev) => {
          const statusBadge = getStatusBadge(ev.status);

          return (
            <Card
              key={ev.id}
              style={styles.eventCard}
              onPress={() => router.push(`/events/${ev.id}` as any)}
            >
              {/* Event Header */}
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLeft}>
                  <Text style={styles.eventTitle}>{ev.title}</Text>
                  <Text style={styles.eventLocation}>
                    {ev.location} · {ev.guestCount} Guests
                  </Text>
                </View>

                <Badge variant={statusBadge.variant}>
                  {statusBadge.label}
                </Badge>
              </View>

              {/* Date & Contact Info */}
              <View style={styles.dateRow}>
                <View style={styles.dateChip}>
                  <VectorIcon name="Calendar" size={12} color={Colors.brand.primary} />
                  <Text style={styles.dateChipText}>{ev.date} at {ev.time}</Text>
                </View>

                <Text style={styles.contactText}>Contact: {ev.contactPerson}</Text>
              </View>

              {/* Menu items preview */}
              <View style={styles.menuPreviewRow}>
                <Text style={styles.menuPreviewText}>
                  Menus: {ev.menuItems.map((m) => `${m.portionCount}x ${m.recipeName}`).join(', ')}
                </Text>
              </View>

              {/* Shortage Alert Badge if needed */}
              {ev.hasShortage && (
                <View style={styles.shortageBanner}>
                  <VectorIcon name="AlertTriangle" size={14} color={Colors.critical.main} />
                  <Text style={styles.shortageBannerText}>
                    {ev.shortageCount} ingredients exceed on-hand stock ({formatCurrency(ev.totalShortageCost)} shortage)
                  </Text>
                </View>
              )}

              {/* Card Footer */}
              <View style={styles.cardFooter}>
                <Text style={styles.costLabel}>
                  Est. Food Cost: <Text style={styles.bold}>{formatCurrency(ev.totalEstimatedCost)}</Text>
                </Text>

                <View style={styles.viewDetailsBtn}>
                  <Text style={styles.viewDetailsText}>View Prep BOM</Text>
                  <VectorIcon name="ChevronRight" size={14} color={Colors.brand.primary} />
                </View>
              </View>
            </Card>
          );
        })}
      </ScrollView>

      {/* Plan New Event Modal */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => {
          Keyboard.dismiss();
          setShowCreateModal(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={styles.modalBackdropDismiss}
            onPress={() => {
              if (isKeyboardVisible) {
                Keyboard.dismiss();
              } else {
                setShowCreateModal(false);
              }
            }}
          />
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, Spacing.md) + Spacing.md },
            ]}
          >
            <View style={styles.modalGrabber} />

            <View style={styles.modalHeaderRow}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.modalTitle}>
                  {t('events.modalTitle', { defaultValue: 'Plan Catering Event' })}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {t('events.modalSubtitle', {
                    defaultValue: 'Create a banquet or event to explode BOM ingredient requirements',
                  })}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setShowCreateModal(false);
                }}
                hitSlop={10}
                style={styles.modalCloseBtn}
                accessibilityLabel={t('common.close', { defaultValue: 'Close' })}
              >
                <VectorIcon name="X" size={18} color={Colors.neutral.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>
                  {t('events.eventNameLabel', { defaultValue: 'Event Name' })}
                </Text>
                <TextInput
                  ref={titleInputRef}
                  style={styles.textInput}
                  placeholder={t('events.eventNamePlaceholder', {
                    defaultValue: 'e.g. Annual Tech Gala Banquet',
                  })}
                  placeholderTextColor={Colors.neutral.textTertiary}
                  value={newTitle}
                  onChangeText={setNewTitle}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => dateInputRef.current?.focus()}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>
                  {t('events.eventDate', { defaultValue: 'Event Date' })}
                </Text>
                <TextInput
                  ref={dateInputRef}
                  style={styles.textInput}
                  placeholder="e.g. 20 Mar 2026"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  value={newDate}
                  onChangeText={setNewDate}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => guestsInputRef.current?.focus()}
                />
              </View>

              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>
                    {t('events.guestCount', { defaultValue: 'Guests' })}
                  </Text>
                  <TextInput
                    ref={guestsInputRef}
                    style={styles.textInput}
                    placeholder="50"
                    keyboardType="number-pad"
                    returnKeyType="done"
                    inputAccessoryViewID={
                      Platform.OS === 'ios' ? GUESTS_KEYBOARD_ACCESSORY_ID : undefined
                    }
                    placeholderTextColor={Colors.neutral.textTertiary}
                    value={newGuests}
                    onChangeText={(val) => setNewGuests(val.replace(/[^0-9]/g, ''))}
                    onSubmitEditing={() => locationInputRef.current?.focus()}
                  />
                </View>

                <View style={[styles.inputGroup, { flex: 1.5 }]}>
                  <Text style={styles.inputLabel}>
                    {t('events.location', { defaultValue: 'Room / Location' })}
                  </Text>
                  <TextInput
                    ref={locationInputRef}
                    style={styles.textInput}
                    placeholder="Main Hall"
                    placeholderTextColor={Colors.neutral.textTertiary}
                    value={newLocation}
                    onChangeText={setNewLocation}
                    returnKeyType="done"
                    onSubmitEditing={() => Keyboard.dismiss()}
                  />
                </View>
              </View>

              <View style={styles.modalBtnRow}>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setShowCreateModal(false);
                  }}
                  style={styles.modalCancelBtn}
                >
                  <Text style={styles.modalCancelText}>
                    {t('common.cancel', { defaultValue: 'Cancel' })}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    handleCreateQuickEvent();
                  }}
                  style={styles.modalSaveBtn}
                >
                  <Text style={styles.modalSaveText}>
                    {t('events.scheduleAndCalculate', {
                      defaultValue: 'Schedule & Explode BOM',
                    })}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>

        {Platform.OS === 'ios' && (
          <InputAccessoryView nativeID={GUESTS_KEYBOARD_ACCESSORY_ID}>
            <View style={styles.keyboardAccessoryBar}>
              <Pressable
                onPress={() => titleInputRef.current?.focus()}
                style={styles.keyboardAccessorySecondaryBtn}
              >
                <VectorIcon name="ArrowLeft" size={14} color={Colors.neutral.textPrimary} />
                <Text style={styles.keyboardAccessorySecondaryText}>
                  {t('events.eventNameLabel', { defaultValue: 'Event Name' })}
                </Text>
              </Pressable>

              <View style={styles.keyboardAccessoryRight}>
                <Pressable
                  onPress={() => locationInputRef.current?.focus()}
                  style={styles.keyboardAccessoryNextBtn}
                >
                  <Text style={styles.keyboardAccessoryNextText}>
                    {t('common.next', { defaultValue: 'Next' })}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => Keyboard.dismiss()}
                  style={styles.keyboardAccessoryDoneBtn}
                >
                  <Text style={styles.keyboardAccessoryDoneText}>
                    {t('common.done', { defaultValue: 'Done' })}
                  </Text>
                </Pressable>
              </View>
            </View>
          </InputAccessoryView>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    gap: 4,
  },
  newBtnText: {
    ...Typography.labelMedium,
    color: '#ffffff',
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
  tabBar: {
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.border,
  },
  tabContent: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  tabItem: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.background,
  },
  tabItemActive: {
    backgroundColor: '#dcfce7',
  },
  tabText: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    fontWeight: '600',
  },
  tabTextActive: {
    color: Colors.brand.primary,
    fontWeight: '700',
  },
  content: {
    padding: Spacing.md,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  metricCard: {
    flex: 1,
    padding: Spacing.sm,
    alignItems: 'center',
  },
  metricNum: {
    ...Typography.titleLarge,
    fontWeight: '800',
    color: Colors.neutral.textPrimary,
  },
  metricLabel: {
    ...Typography.labelSmall,
    color: Colors.neutral.textSecondary,
    textAlign: 'center',
    marginTop: 2,
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    marginBottom: Spacing.md,
  },
  searchInput: {
    flex: 1,
    marginLeft: Spacing.sm,
    ...Typography.bodyMedium,
    color: Colors.neutral.textPrimary,
    padding: 0,
  },
  poqBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    marginBottom: Spacing.md,
    ...Shadows.sm,
  },
  poqIconBox: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    backgroundColor: '#dcfce7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  poqInfo: {
    flex: 1,
  },
  poqTitle: {
    ...Typography.bodyMedium,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  poqSub: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    fontSize: 12,
  },
  loadingBox: {
    paddingVertical: Spacing.xxl,
    alignItems: 'center',
  },
  loadingText: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    marginTop: Spacing.sm,
  },
  emptyState: {
    paddingVertical: Spacing.xxl,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  emptyTitle: {
    ...Typography.titleMedium,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
    marginBottom: 4,
  },
  emptySub: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: Spacing.lg,
  },
  emptyActionBtn: {
    backgroundColor: Colors.brand.primary,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
  },
  emptyActionBtnText: {
    ...Typography.labelMedium,
    color: '#ffffff',
    fontWeight: '700',
  },
  eventCard: {
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.xs,
  },
  cardHeaderLeft: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  eventTitle: {
    ...Typography.titleMedium,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  eventLocation: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
  },
  dateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.xs,
  },
  dateChipText: {
    fontSize: 11,
    color: Colors.brand.primary,
    fontWeight: '600',
  },
  contactText: {
    ...Typography.labelSmall,
    color: Colors.neutral.textTertiary,
  },
  menuPreviewRow: {
    marginTop: 8,
  },
  menuPreviewText: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    fontSize: 12,
  },
  shortageBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fef2f2',
    padding: Spacing.xs + 2,
    borderRadius: Radius.md,
    marginTop: Spacing.xs,
  },
  shortageBannerText: {
    ...Typography.labelSmall,
    color: Colors.critical.dark,
    fontWeight: '600',
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.border,
  },
  costLabel: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
  },
  bold: {
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  viewDetailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewDetailsText: {
    ...Typography.labelSmall,
    color: Colors.brand.primary,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalBackdropDismiss: {
    flex: 1,
  },
  modalSheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    maxHeight: '88%',
    ...Shadows.lg,
  },
  modalGrabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.neutral.border,
    alignSelf: 'center',
    marginBottom: Spacing.sm,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.neutral.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    ...Typography.titleLarge,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  modalSubtitle: {
    ...Typography.bodySmall,
    color: Colors.neutral.textSecondary,
    marginBottom: Spacing.md,
  },
  inputGroup: {
    marginBottom: Spacing.sm,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  inputLabel: {
    ...Typography.labelSmall,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
    marginBottom: 4,
  },
  textInput: {
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    ...Typography.bodyMedium,
    color: Colors.neutral.textPrimary,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  modalCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  modalCancelText: {
    ...Typography.labelMedium,
    color: Colors.neutral.textSecondary,
    fontWeight: '600',
  },
  modalSaveBtn: {
    flex: 2,
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  modalSaveText: {
    ...Typography.labelMedium,
    color: '#ffffff',
    fontWeight: '700',
  },
  keyboardAccessoryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8fafc',
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
  },
  keyboardAccessorySecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  keyboardAccessorySecondaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  keyboardAccessoryRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  keyboardAccessoryNextBtn: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: '#e2e8f0',
  },
  keyboardAccessoryNextText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  keyboardAccessoryDoneBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: Colors.brand.primary,
  },
  keyboardAccessoryDoneText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
});
