import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { VectorIcon } from '@/components/ui/icons';
import { TopBar } from '@/components/ui/top-bar';
import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useI18n } from '@/i18n/I18nContext';
import { RecipeGroup, recipeGroupService } from '@/services/recipeGroupService';
import { Recipe, recipeService } from '@/services/recipeService';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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

export default function RecipesListScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, formatCurrency, language } = useI18n();
  const isDe = language === 'de';

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeGroups, setRecipeGroups] = useState<RecipeGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');

  // Manage Recipe Groups Modal
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupParentId, setNewGroupParentId] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    const groups = await recipeGroupService.getAllGroups();
    setRecipeGroups(groups);
  }, []);

  useEffect(() => {
    let active = true;
    void recipeGroupService.getAllGroups().then((groups) => {
      if (active) setRecipeGroups(groups);
    });
    const unsub = recipeGroupService.subscribe(() => {
      void recipeGroupService.getAllGroups().then((groups) => {
        if (active) setRecipeGroups(groups);
      });
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const loadRecipes = useCallback(async () => {
    try {
      const data = await recipeService.getRecipes();
      setRecipes(data);
    } catch {
      // Safe fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRecipes();
      loadGroups();
    }, [loadRecipes, loadGroups])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadRecipes();
    loadGroups();
  }, [loadRecipes, loadGroups]);

  const topLevelGroups = useMemo(() => {
    void recipeGroups;
    return recipeGroupService.getChildGroups(null);
  }, [recipeGroups]);

  const groupsTree = useMemo(() => {
    void recipeGroups;
    return recipeGroupService.getGroupsTree();
  }, [recipeGroups]);

  const activeAncestors = useMemo(() => {
    void recipeGroups;
    if (selectedGroupId === 'all') return [];
    return recipeGroupService.getAncestors(selectedGroupId);
  }, [selectedGroupId, recipeGroups]);

  const activeSubfolders = useMemo(() => {
    void recipeGroups;
    if (selectedGroupId === 'all') return [];
    const direct = recipeGroupService.getChildGroups(selectedGroupId);
    if (direct.length > 0) return direct;
    const current = recipeGroupService.resolveGroup(selectedGroupId);
    if (current?.parentId) {
      return recipeGroupService.getChildGroups(current.parentId);
    }
    return [];
  }, [selectedGroupId, recipeGroups]);

  const activeParentForSub = useMemo(() => {
    if (selectedGroupId === 'all') return null;
    const direct = recipeGroupService.getChildGroups(selectedGroupId);
    if (direct.length > 0) return selectedGroupId;
    const current = recipeGroupService.resolveGroup(selectedGroupId);
    return current?.parentId || selectedGroupId;
  }, [selectedGroupId, recipeGroups]);

  const handleCreateGroup = async () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    const created = await recipeGroupService.addGroup(trimmed, newGroupParentId);
    setNewGroupName('');
    setNewGroupParentId(null);
    setSelectedGroupId(created.id);
    setShowGroupModal(false);
  };

  const handleDeleteGroup = (group: RecipeGroup) => {
    const label = recipeGroupService.getGroupLabel(group, language);
    Alert.alert(
      isDe ? 'Rezeptgruppe löschen' : 'Delete Recipe Group',
      isDe
        ? `Möchten Sie die Gruppe „${label}“ wirklich löschen?`
        : `Are you sure you want to delete "${label}"?`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            const removed = new Set(recipeGroupService.getDescendantIds(group.id));
            await recipeGroupService.deleteGroup(group.id);
            if (removed.has(selectedGroupId)) {
              setSelectedGroupId(group.parentId || 'all');
            }
          },
        },
      ]
    );
  };

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      const catPath = recipeGroupService.getGroupPath(r.category || '', language).toLowerCase();
      const matchesSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.category && r.category.toLowerCase().includes(q)) ||
        catPath.includes(q) ||
        (r.code && r.code.toLowerCase().includes(q)) ||
        (r.posItemName && r.posItemName.toLowerCase().includes(q));

      if (!matchesSearch) return false;
      if (selectedGroupId === 'all') return true;
      return recipeGroupService.matchesGroup(r.category || '', selectedGroupId);
    });
  }, [recipes, search, selectedGroupId, language]);

  return (
    <View style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}>
      <TopBar
        title={t('recipes.title')}
        subtitle={
          isDe
            ? 'Rezepte in Gruppen organisieren (z. B. Pasta, Beef)'
            : 'Organize recipes into groups (e.g. Pasta, Beef)'
        }
        showBack
        right={
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                setNewGroupParentId(selectedGroupId === 'all' ? null : selectedGroupId);
                setShowGroupModal(true);
              }}
              style={({ pressed }) => [styles.headerGroupBtn, pressed && styles.pressed]}
              accessibilityLabel={isDe ? 'Rezeptgruppen verwalten' : 'Manage recipe groups'}
            >
              <VectorIcon name="FolderPlus" size={17} color={Colors.brand.dark} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/recipes/create' as any)}
              style={({ pressed }) => [styles.headerAddBtn, pressed && styles.pressed]}
              accessibilityLabel={t('recipes.newRecipe')}
            >
              <VectorIcon name="Plus" size={18} color="#FFFFFF" strokeWidth={2.5} />
            </Pressable>
          </View>
        }
      />

      {/* Search & Hierarchical Recipe Groups Filter Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInputWrapper}>
          <VectorIcon name="Search" size={16} color={Colors.neutral.textTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder={
              isDe
                ? 'Rezeptname, Code oder Gruppe suchen...'
                : 'Search recipe name, code, or group...'
            }
            placeholderTextColor={Colors.neutral.textTertiary}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            autoComplete="off"
            textContentType="none"
            importantForAutofill="no"
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <VectorIcon name="X" size={16} color={Colors.neutral.textTertiary} />
            </Pressable>
          )}
        </View>

        {/* Top-Level Recipe Group Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.groupChipsRow}
        >
          <Pressable
            onPress={() => setSelectedGroupId('all')}
            style={[
              styles.groupChip,
              selectedGroupId === 'all' && styles.groupChipActive,
            ]}
          >
            <Text
              style={[
                styles.groupChipText,
                selectedGroupId === 'all' && styles.groupChipTextActive,
              ]}
            >
              {t('common.all')} ({recipes.length})
            </Text>
          </Pressable>

          {topLevelGroups.map((grp) => {
            const active =
              selectedGroupId === grp.id ||
              activeAncestors.some((a) => a.id === grp.id);
            const label = recipeGroupService.getGroupLabel(grp, language);
            const subCount = recipeGroupService.getChildGroups(grp.id).length;
            return (
              <Pressable
                key={grp.id}
                onPress={() => setSelectedGroupId(grp.id)}
                style={[styles.groupChip, active && styles.groupChipActive]}
              >
                <VectorIcon
                  name={subCount > 0 ? 'FolderOpen' : 'Folder'}
                  size={12}
                  color={active ? '#ffffff' : Colors.neutral.textSecondary}
                />
                <Text
                  style={[
                    styles.groupChipText,
                    active && styles.groupChipTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => {
              setNewGroupParentId(null);
              setShowGroupModal(true);
            }}
            style={styles.addGroupChip}
          >
            <VectorIcon name="Plus" size={12} color={Colors.brand.dark} />
            <Text style={styles.addGroupChipText}>
              {isDe ? 'Gruppe' : 'Group'}
            </Text>
          </Pressable>
        </ScrollView>

        {/* Breadcrumb & Subfolder Drill-Down (e.g. Kitchen > Hot Kitchen > Pasta) */}
        {selectedGroupId !== 'all' && (
          <View style={styles.subfolderArea}>
            <View style={styles.breadcrumbRow}>
              <Pressable onPress={() => setSelectedGroupId('all')}>
                <Text style={styles.breadcrumbLink}>{t('common.all')}</Text>
              </Pressable>
              {activeAncestors.map((anc, idx) => {
                const isLast = idx === activeAncestors.length - 1;
                return (
                  <React.Fragment key={anc.id}>
                    <VectorIcon name="ChevronRight" size={12} color={Colors.neutral.textTertiary} />
                    <Pressable onPress={() => setSelectedGroupId(anc.id)}>
                      <Text
                        style={[
                          styles.breadcrumbLink,
                          isLast && styles.breadcrumbCurrent,
                        ]}
                      >
                        {recipeGroupService.getGroupLabel(anc, language)}
                      </Text>
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.groupChipsRow}
            >
              {activeSubfolders.map((sub) => {
                const isSubActive = selectedGroupId === sub.id;
                const subLabel = recipeGroupService.getGroupLabel(sub, language);
                return (
                  <Pressable
                    key={sub.id}
                    onPress={() => setSelectedGroupId(sub.id)}
                    style={[
                      styles.subChip,
                      isSubActive && styles.subChipActive,
                    ]}
                  >
                    <VectorIcon
                      name="Folder"
                      size={11}
                      color={isSubActive ? '#FFFFFF' : Colors.brand.dark}
                    />
                    <Text
                      style={[
                        styles.subChipText,
                        isSubActive && styles.subChipTextActive,
                      ]}
                    >
                      {subLabel}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={() => {
                  setNewGroupParentId(activeParentForSub || selectedGroupId);
                  setShowGroupModal(true);
                }}
                style={styles.addSubChip}
              >
                <VectorIcon name="Plus" size={11} color={Colors.brand.primary} />
                <Text style={styles.addSubChipText}>
                  {isDe ? 'Untergruppe' : 'Subgroup'}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        )}
      </View>

      {/* Recipes-only List */}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 90 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="small" color={Colors.brand.primary} />
            <Text style={styles.loaderText}>{t('common.loading')}</Text>
          </View>
        ) : filteredRecipes.length === 0 ? (
          <View style={styles.emptyContainer}>
            <VectorIcon name="BookOpen" size={44} color={Colors.neutral.textTertiary} />
            <Text style={styles.emptyTitle}>{t('recipes.emptyState')}</Text>
            <Text style={styles.emptySubtitle}>{t('recipes.emptyStateDesc')}</Text>
            <Pressable
              onPress={() => router.push('/recipes/create' as any)}
              style={styles.emptyButton}
            >
              <VectorIcon name="Plus" size={16} color="#ffffff" />
              <Text style={styles.emptyButtonText}>{t('recipes.newRecipe')}</Text>
            </Pressable>
          </View>
        ) : (
          filteredRecipes.map((recipe) => {
            const hasOutOfStockIngredient = recipe.ingredients.some(
              (i) => i.availableStock !== undefined && i.availableStock <= 0
            );
            const hasLowStockIngredient = recipe.ingredients.some(
              (i) => i.availableStock !== undefined && i.availableStock > 0 && i.availableStock <= 2
            );
            const groupPath = recipe.category
              ? recipeGroupService.getGroupPath(recipe.category, language)
              : '';

            return (
              <Card
                key={recipe.id}
                style={styles.recipeCard}
                onPress={() => router.push(`/recipes/${recipe.id}` as any)}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeaderLeft}>
                    <Text style={styles.recipeName}>{recipe.name}</Text>
                    <View style={styles.badgeRow}>
                      {groupPath ? (
                        <View style={styles.categoryBadge}>
                          <Text style={styles.categoryText}>{groupPath}</Text>
                        </View>
                      ) : null}
                      {recipe.code ? (
                        <Text style={styles.codeText}>#{recipe.code}</Text>
                      ) : null}
                    </View>
                  </View>

                  <Badge variant={recipe.isActive ? 'green' : 'gray'}>
                    {recipe.isActive ? t('common.active') : t('common.inactive')}
                  </Badge>
                </View>

                <View style={styles.stockStatusRow}>
                  {hasOutOfStockIngredient ? (
                    <View style={styles.stockAlertBadge}>
                      <VectorIcon name="AlertCircle" size={12} color={Colors.critical.main} />
                      <Text style={styles.stockAlertText}>
                        {t('recipes.outOfStockBadge')}
                      </Text>
                    </View>
                  ) : hasLowStockIngredient ? (
                    <View style={styles.stockWarningBadge}>
                      <VectorIcon name="AlertTriangle" size={12} color={Colors.warning.dark} />
                      <Text style={styles.stockWarningText}>
                        {t('recipes.lowStockBadge')}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.stockReadyBadge}>
                      <VectorIcon name="CheckCircle" size={12} color={Colors.brand.primary} />
                      <Text style={styles.stockReadyText}>
                        {t('recipes.readyBadge')}
                      </Text>
                    </View>
                  )}

                  <Text style={styles.ingredientsCountText}>
                    {recipe.ingredients.length}{' '}
                    {recipe.ingredients.length === 1
                      ? t('recipes.ingredientOne')
                      : t('recipes.ingredientOther')}
                  </Text>
                </View>

                {/* Food Cost Footer Row */}
                <View style={styles.cardFooter}>
                  <View>
                    <Text style={styles.foodCostLabel}>
                      {isDe ? 'Wareneinsatz / Portion' : 'Food Cost / Portion'}
                    </Text>
                    <Text style={styles.foodCostVal}>
                      {formatCurrency(recipe.costPerPortion || 0)}
                    </Text>
                  </View>

                  <View style={styles.footerRight}>
                    <Text style={styles.yieldText}>
                      {recipe.portionYield || 1}{' '}
                      {(recipe.portionYield || 1) === 1
                        ? isDe
                          ? 'Portion'
                          : 'Portion'
                        : t('recipes.portions')}
                    </Text>
                    <VectorIcon name="ChevronRight" size={16} color={Colors.neutral.textTertiary} />
                  </View>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* ── Manage Recipe Groups Modal ── */}
      <Modal
        visible={showGroupModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowGroupModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { paddingBottom: Math.max(insets.bottom, Spacing.lg) }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {isDe ? 'Rezeptgruppen verwalten' : 'Manage Recipe Groups'}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {isDe
                    ? 'Organisieren Sie Rezepte in Gruppen & Unterordnern (z. B. Küche › Warme Küche › Pasta, Beef)'
                    : 'Organize recipes into groups & subfolders (e.g. Kitchen › Hot Kitchen › Pasta, Beef)'}
                </Text>
              </View>
              <Pressable onPress={() => setShowGroupModal(false)} style={styles.closeBtn}>
                <VectorIcon name="X" size={18} color={Colors.neutral.textSecondary} />
              </Pressable>
            </View>

            {/* Create Group Form */}
            <View style={styles.createGroupBox}>
              <Text style={styles.fieldLabel}>
                {isDe ? 'Übergeordnete Gruppe (optional)' : 'Parent Group (Optional)'}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
              >
                <Pressable
                  onPress={() => setNewGroupParentId(null)}
                  style={[
                    styles.parentChip,
                    newGroupParentId === null && styles.parentChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.parentChipText,
                      newGroupParentId === null && styles.parentChipTextActive,
                    ]}
                  >
                    {isDe ? 'Hauptgruppe' : 'Top-Level'}
                  </Text>
                </Pressable>
                {groupsTree.map(({ group, depth }) => {
                  const sel = newGroupParentId === group.id;
                  const lbl = recipeGroupService.getGroupLabel(group, language);
                  return (
                    <Pressable
                      key={group.id}
                      onPress={() => setNewGroupParentId(group.id)}
                      style={[styles.parentChip, sel && styles.parentChipActive]}
                    >
                      <Text style={[styles.parentChipText, sel && styles.parentChipTextActive]}>
                        {depth > 0 ? `${'› '.repeat(depth)}${lbl}` : lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={[styles.fieldLabel, { marginTop: Spacing.xs }]}>
                {newGroupParentId
                  ? isDe
                    ? `Neue Untergruppe in „${recipeGroupService.getGroupLabel(newGroupParentId, language)}“`
                    : `New Subgroup inside "${recipeGroupService.getGroupLabel(newGroupParentId, language)}"`
                  : isDe
                  ? 'Name der Rezeptgruppe'
                  : 'Recipe Group Name'}
              </Text>
              <View style={styles.newGroupRow}>
                <TextInput
                  value={newGroupName}
                  onChangeText={setNewGroupName}
                  placeholder={isDe ? 'z. B. Pasta, Beef, Risotto...' : 'e.g. Pasta, Beef, Risotto...'}
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={styles.newGroupInput}
                />
                <Button
                  label={t('itemModal.createGroupBtn')}
                  variant="primary"
                  size="sm"
                  onPress={handleCreateGroup}
                />
              </View>
            </View>

            {/* Existing Recipe Groups Tree */}
            <Text style={styles.fieldLabel}>
              {isDe ? 'Vorhandene Rezeptgruppen' : 'Existing Recipe Groups'}
            </Text>
            <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
              {groupsTree.map(({ group, depth }) => {
                const lbl = recipeGroupService.getGroupLabel(group, language);
                const subCount = recipeGroupService.getChildGroups(group.id).length;
                return (
                  <View
                    key={group.id}
                    style={[
                      styles.treeRow,
                      depth > 0 && { paddingLeft: Math.min(depth * 18, 54) },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        setSelectedGroupId(group.id);
                        setShowGroupModal(false);
                      }}
                      style={styles.treeRowLeft}
                    >
                      <VectorIcon
                        name={subCount > 0 ? 'FolderOpen' : 'Folder'}
                        size={15}
                        color={Colors.brand.dark}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.treeRowName}>
                          {depth > 0 ? `↳ ${lbl}` : lbl}
                        </Text>
                        {depth > 0 && (
                          <Text style={styles.treeRowPath}>
                            {recipeGroupService.getGroupPath(group.id, language)}
                          </Text>
                        )}
                      </View>
                    </Pressable>

                    <Pressable
                      onPress={() => setNewGroupParentId(group.id)}
                      hitSlop={6}
                      style={styles.treeIconBtn}
                    >
                      <VectorIcon name="FolderPlus" size={15} color={Colors.brand.primary} />
                    </Pressable>

                    <Pressable
                      onPress={() => handleDeleteGroup(group)}
                      hitSlop={6}
                      style={styles.treeIconBtn}
                    >
                      <VectorIcon name="Trash2" size={15} color={Colors.critical.main} />
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerGroupBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAddBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.brand.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    backgroundColor: Colors.neutral.card,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
    gap: Spacing.sm,
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    paddingHorizontal: Spacing.sm,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: Colors.neutral.textPrimary,
    padding: 0,
  },
  groupChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  groupChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.borderLight,
  },
  groupChipActive: {
    backgroundColor: Colors.neutral.textPrimary,
    borderColor: Colors.neutral.textPrimary,
  },
  groupChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  groupChipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  addGroupChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
  },
  addGroupChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  subfolderArea: {
    gap: 6,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  breadcrumbLink: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  breadcrumbCurrent: {
    color: Colors.brand.dark,
    fontWeight: '700',
  },
  subChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
  },
  subChipActive: {
    backgroundColor: Colors.brand.primary,
    borderColor: Colors.brand.primary,
  },
  subChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.brand.dark,
  },
  subChipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  addSubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.brand.primary,
    backgroundColor: Colors.neutral.card,
  },
  addSubChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  loaderContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing['2xl'],
    gap: Spacing.xs,
  },
  loaderText: {
    fontSize: 13,
    color: Colors.neutral.textSecondary,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing['2xl'],
    gap: Spacing.sm,
  },
  emptyTitle: {
    ...Typography.cardTitle,
    fontSize: 16,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.neutral.textSecondary,
    textAlign: 'center',
    paddingHorizontal: Spacing.lg,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.brand.primary,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    marginTop: Spacing.xs,
  },
  emptyButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  recipeCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  cardHeaderLeft: {
    flex: 1,
    gap: 4,
  },
  recipeName: {
    ...Typography.cardTitle,
    fontSize: 15,
    color: Colors.neutral.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  categoryBadge: {
    backgroundColor: Colors.brand.subtle,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.brand.dark,
  },
  codeText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: Colors.neutral.textTertiary,
    fontWeight: '600',
  },
  stockStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stockAlertBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.critical.subtle,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  stockAlertText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.critical.main,
  },
  stockWarningBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.warning.subtle,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  stockWarningText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.warning.dark,
  },
  stockReadyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.brand.subtle,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  stockReadyText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.brand.primary,
  },
  ingredientsCountText: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    fontWeight: '600',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
  },
  foodCostLabel: {
    fontSize: 10,
    color: Colors.neutral.textTertiary,
    fontWeight: '600',
  },
  foodCostVal: {
    ...Typography.monoValue,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  yieldText: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Colors.neutral.card,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    gap: Spacing.md,
    ...Shadows.modal,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.borderLight,
  },
  createGroupBox: {
    backgroundColor: Colors.neutral.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  parentChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  parentChipActive: {
    backgroundColor: Colors.brand.primary,
    borderColor: Colors.brand.primary,
  },
  parentChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  parentChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  newGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  newGroupInput: {
    flex: 1,
    height: 40,
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 13,
    color: Colors.neutral.textPrimary,
  },
  treeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  treeRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  treeRowName: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  treeRowPath: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
  },
  treeIconBtn: {
    padding: 6,
  },
  pressed: {
    opacity: 0.75,
  },
});
