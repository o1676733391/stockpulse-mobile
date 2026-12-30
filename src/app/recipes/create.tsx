import { AddEditInventoryModal } from '@/components/inventory/add-edit-item-modal';
import { Card } from '@/components/ui/card';
import { DesktopAccessNotice } from '@/components/ui/desktop-access-notice';
import { VectorIcon } from '@/components/ui/icons';
import { TopBar } from '@/components/ui/top-bar';
import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useI18n } from '@/i18n/I18nContext';
import { customUnitService } from '@/services/customUnitService';
import { inventoryService } from '@/services/inventoryService';
import {
  FOOD_CATEGORIES,
  DRINK_CATEGORIES,
  recipeService,
} from '@/services/recipeService';
import { UpperGroup, upperGroupService } from '@/services/upperGroupService';
import { InventoryItem } from '@/types/inventory';
import {
  convertUnitQuantity,
  RECIPE_STANDARD_UNITS,
} from '@/utils/unitConversion';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface DraftIngredient {
  id: string;
  itemId: string;
  itemName: string;
  itemSku: string;
  quantity: string;
  unit: string;
  inventoryUnit: string;
  wastePercentage: string;
  cookingLossPercentage: string;
  costPerUnit: number;
  availableStock: number;
}

export default function CreateRecipeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, formatCurrency, formatNumber } = useI18n();

  // Basic info
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState<string>('Main Course');
  const [portionYield, setPortionYield] = useState('1');
  const [posItemName, setPosItemName] = useState('');
  const [isActive, setIsActive] = useState(true);

  // Available inventory items from stock
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);

  // Draft ingredients
  const [ingredients, setIngredients] = useState<DraftIngredient[]>([]);

  // Modals & Pickers
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [customGroupInput, setCustomGroupInput] = useState('');
  const [customUpperGroups, setCustomUpperGroups] = useState<UpperGroup[]>([]);
  const [pickerTargetRowId, setPickerTargetRowId] = useState<string | null>(null);
  const [unitPickerRowId, setUnitPickerRowId] = useState<string | null>(null);
  const [availableUnits, setAvailableUnits] = useState<string[]>([...RECIPE_STANDARD_UNITS]);
  const [pendingNewMaterialRowId, setPendingNewMaterialRowId] = useState<string | null>(null);
  const [pickerRowWasNew, setPickerRowWasNew] = useState(false);
  const [showAddRawMaterialModal, setShowAddRawMaterialModal] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    upperGroupService.getAllGroups().then(setCustomUpperGroups);
  }, [showCategoryPicker]);

  useEffect(() => {
    customUnitService
      .getAllUnits()
      .then((customList) => {
        const merged = Array.from(new Set<string>([...RECIPE_STANDARD_UNITS, ...customList]));
        setAvailableUnits(merged);
      })
      .catch(() => {});
  }, [showAddRawMaterialModal]);

  // Load available raw materials from inventory
  useEffect(() => {
    async function fetchInventory() {
      try {
        setLoadingItems(true);
        const items = await inventoryService.getItems();
        setInventoryItems(items);
        // Start with one clean unselected ingredient row so the user picks the exact ingredient
        setIngredients((prev) =>
          prev.length > 0
            ? prev
            : [
                {
                  id: 'ing_1',
                  itemId: '',
                  itemName: '',
                  itemSku: '',
                  quantity: '1',
                  unit: 'kg',
                  inventoryUnit: 'kg',
                  wastePercentage: '0',
                  cookingLossPercentage: '0',
                  costPerUnit: 0,
                  availableStock: 0,
                },
              ]
        );
      } catch {
        // Fallback
      } finally {
        setLoadingItems(false);
      }
    }
    fetchInventory();
  }, []);

  // Filtered inventory items for picker modal
  const filteredInventory = useMemo(() => {
    if (!itemSearch.trim()) return inventoryItems;
    const query = itemSearch.toLowerCase();
    return inventoryItems.filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        item.sku.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query)
    );
  }, [inventoryItems, itemSearch]);

  // Estimated Cost / Serving calculation (unit-aware + shrinkage + cooking loss)
  const estimatedCostPerServing = useMemo(() => {
    const yieldNum = Math.max(1, parseFloat(portionYield.replace(',', '.')) || 1);
    const totalIngredientsCost = ingredients.reduce((sum, ing) => {
      const qty = parseFloat(ing.quantity.replace(',', '.')) || 0;
      const waste = parseFloat(ing.wastePercentage.replace(',', '.')) || 0;
      const cookingLoss = parseFloat(ing.cookingLossPercentage.replace(',', '.')) || 0;
      const convertedQty = convertUnitQuantity(qty, ing.unit, ing.inventoryUnit || ing.unit);
      const effectiveQty = convertedQty * (1 + (waste + cookingLoss) / 100);
      return sum + effectiveQty * (ing.costPerUnit || 0);
    }, 0);
    return totalIngredientsCost / yieldNum;
  }, [ingredients, portionYield]);

  const selectedItemIds = useMemo(
    () => new Set(ingredients.map((i) => i.itemId).filter(Boolean)),
    [ingredients]
  );

  // Add draft ingredient row (never auto-duplicate the previous/first item)
  const addIngredientRow = (preselected?: InventoryItem) => {
    const unitVal = preselected ? preselected.unit || 'kg' : 'kg';
    const newRow: DraftIngredient = {
      id: `ing_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      itemId: preselected ? preselected.id : '',
      itemName: preselected ? preselected.name : '',
      itemSku: preselected ? preselected.sku : '',
      quantity: '1',
      unit: unitVal,
      inventoryUnit: unitVal,
      wastePercentage: '0',
      cookingLossPercentage: '0',
      costPerUnit: preselected ? preselected.costPerUnit || 0 : 0,
      availableStock: preselected ? preselected.physicalStock || 0 : 0,
    };
    setIngredients((prev) => [...prev, newRow]);
    if (!preselected) {
      setItemSearch('');
      setPickerRowWasNew(true);
      setPickerTargetRowId(newRow.id);
    }
  };

  const handleCloseItemPicker = () => {
    if (pickerRowWasNew && pickerTargetRowId) {
      setIngredients((prev) => {
        if (prev.length <= 1) return prev;
        const target = prev.find((r) => r.id === pickerTargetRowId);
        if (target && !target.itemId) {
          return prev.filter((r) => r.id !== pickerTargetRowId);
        }
        return prev;
      });
    }
    setPickerRowWasNew(false);
    setPickerTargetRowId(null);
    setItemSearch('');
  };

  // Remove draft ingredient row
  const removeIngredientRow = (id: string) => {
    setIngredients((prev) => prev.filter((i) => i.id !== id));
  };

  // Update draft ingredient row
  const updateIngredientRow = (id: string, patch: Partial<DraftIngredient>) => {
    setIngredients((prev) =>
      prev.map((i) => (i.id === id ? { ...i, ...patch } : i))
    );
  };

  // Handle selection from inventory picker
  const handleSelectInventoryItem = (item: InventoryItem) => {
    if (!pickerTargetRowId) return;
    const invUnit = item.unit || 'kg';
    updateIngredientRow(pickerTargetRowId, {
      itemId: item.id,
      itemName: item.name,
      itemSku: item.sku,
      unit: invUnit,
      inventoryUnit: invUnit,
      costPerUnit: item.costPerUnit || 0,
      availableStock: item.physicalStock || 0,
    });
    setPickerRowWasNew(false);
    setPickerTargetRowId(null);
    setItemSearch('');
  };

  // Handle new raw material created from inline AddEditInventoryModal
  const handleRawMaterialCreated = (newItem: InventoryItem) => {
    // 1. Add to available inventory items
    setInventoryItems((prev) => [newItem, ...prev]);
    setShowAddRawMaterialModal(false);

    // 2. Automatically fill target row, or first empty row, or append a new row
    const targetRowId =
      pickerTargetRowId ||
      pendingNewMaterialRowId ||
      ingredients.find((r) => !r.itemId)?.id ||
      null;

    if (targetRowId) {
      const invUnit = newItem.unit || 'kg';
      updateIngredientRow(targetRowId, {
        itemId: newItem.id,
        itemName: newItem.name,
        itemSku: newItem.sku,
        unit: invUnit,
        inventoryUnit: invUnit,
        costPerUnit: newItem.costPerUnit || 0,
        availableStock: newItem.physicalStock || 0,
      });
      setPickerRowWasNew(false);
      setPickerTargetRowId(null);
      setPendingNewMaterialRowId(null);
    } else {
      addIngredientRow(newItem);
    }

    Alert.alert(
      'Raw Material Added',
      `"${newItem.name}" is now in inventory and selected for this recipe.`
    );
  };

  // Submit recipe
  const handleSaveRecipe = async () => {
    if (!name.trim()) {
      Alert.alert('Missing Name', 'Please enter a recipe or dish name.');
      return;
    }

    if (ingredients.length === 0) {
      Alert.alert('No Ingredients', 'Please add at least one ingredient to the recipe.');
      return;
    }

    // Validate that all ingredients have an item selected and positive quantity
    for (const ing of ingredients) {
      if (!ing.itemId) {
        Alert.alert('Incomplete Ingredient', 'Please select an inventory item for each ingredient row.');
        return;
      }
      const q = parseFloat(ing.quantity.replace(',', '.'));
      if (isNaN(q) || q <= 0) {
        Alert.alert('Invalid Quantity', `Please enter a valid quantity for "${ing.itemName || 'ingredient'}".`);
        return;
      }
    }

    try {
      setSaving(true);
      const payload = {
        code: code.trim() || undefined,
        name: name.trim(),
        category,
        portionYield: Math.max(1, parseFloat(portionYield.replace(',', '.')) || 1),
        posItemName: posItemName.trim() || undefined,
        isActive,
        ingredients: ingredients.map((ing) => ({
          itemId: ing.itemId,
          quantity: parseFloat(ing.quantity.replace(',', '.')) || 0,
          unit: ing.unit,
          wastePercentage: parseFloat(ing.wastePercentage.replace(',', '.')) || 0,
          cookingLossPercentage: parseFloat(ing.cookingLossPercentage.replace(',', '.')) || 0,
        })),
      };

      const created = await recipeService.createRecipe(payload);
      Alert.alert(
        'Recipe Created',
        `"${created.name}" has been created with ${created.ingredients.length} BOM ingredients.`,
        [
          {
            text: t('common.done'),
            onPress: () => router.replace(`/recipes/${created.id}` as any),
          },
        ]
      );
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Failed to save recipe');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}>
        <TopBar
          title={t('recipes.newRecipe')}
          showBack
          right={
            <Pressable
              onPress={handleSaveRecipe}
              disabled={saving}
              style={({ pressed }) => [styles.saveHeaderBtn, pressed && styles.pressed]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={Colors.brand.primary} />
              ) : (
                <Text style={styles.saveHeaderText}>{t('common.save')}</Text>
              )}
            </Pressable>
          }
        />

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 90 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Manager Desktop / PC Notice */}
          <DesktopAccessNotice compact />

          {/* ── 1. Basic Information Card ── */}
          <Card style={styles.formCard}>
            <Text style={styles.cardHeaderTitle}>{t('common.overview')}</Text>

            {/* Recipe / Dish Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                {t('recipes.recipeName')} <Text style={styles.requiredStar}>*</Text>
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Classic Cheeseburger, Flat White"
                placeholderTextColor={Colors.neutral.textTertiary}
                value={name}
                onChangeText={setName}
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                spellCheck={false}
              />
            </View>

            {/* Category Selector */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{t('recipes.category')}</Text>
              <Pressable
                onPress={() => setShowCategoryPicker(true)}
                style={styles.selectBtn}
              >
                <Text style={styles.selectBtnText}>{category}</Text>
                <VectorIcon name="ChevronDown" size={16} color={Colors.neutral.textSecondary} />
              </Pressable>
            </View>

            {/* Portion Yield & Recipe Code Row */}
            <View style={[styles.twoColRow, { alignItems: 'flex-end' }]}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('recipes.portionYield')}</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="numeric"
                  placeholder="1"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  value={portionYield}
                  onChangeText={setPortionYield}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                />
              </View>

              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('recipes.recipeCode')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Auto-generated"
                  placeholderTextColor={Colors.neutral.textTertiary}
                  value={code}
                  onChangeText={setCode}
                  autoCapitalize="characters"
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                />
              </View>
            </View>

            {/* POS Item Name Mapping */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{t('recipes.posItemName')}</Text>
              <TextInput
                style={styles.textInput}
                placeholder={t('recipes.posItemPlaceholder')}
                placeholderTextColor={Colors.neutral.textTertiary}
                value={posItemName}
                onChangeText={setPosItemName}
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                spellCheck={false}
              />
              <Text style={styles.inputHint}>
                Maps this recipe to OCR / POS register text lines for automatic deduction.
              </Text>
            </View>

            {/* Active for Deductions Toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleLeft}>
                <Text style={styles.toggleTitle}>{t('recipes.activeDeductions')}</Text>
                <Text style={styles.toggleSub}>
                  Deducts ingredients from inventory on confirmed sales
                </Text>
              </View>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
                trackColor={{ false: Colors.neutral.border, true: Colors.brand.primary }}
              />
            </View>
          </Card>

          {/* ── 2. Ingredients & BOM (Bill of Materials) ── */}
          <Card style={styles.formCard}>
            <View style={styles.ingredientsHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeaderTitle}>{t('recipes.ingredientsBom')}</Text>
                <Text style={styles.costEstimateText}>
                  Est. {formatCurrency(estimatedCostPerServing)} / serving
                </Text>
              </View>
            </View>

            {/* Two Explicitly Selectable Ingredient Source Categories:
                1. Existing Inventory Product List  |  2. Create a New Product */}
            <View style={styles.ingredientSourceGrid}>
              <Pressable
                onPress={() => {
                  const emptyRow = ingredients.find((r) => !r.itemId);
                  if (emptyRow) {
                    setPickerRowWasNew(false);
                    setPickerTargetRowId(emptyRow.id);
                  } else {
                    addIngredientRow();
                  }
                }}
                style={({ pressed }) => [styles.sourceCategoryCard, pressed && styles.pressed]}
              >
                <View style={styles.sourceIconBadge}>
                  <VectorIcon name="Package" size={16} color={Colors.brand.primary} />
                </View>
                <Text style={styles.sourceCategoryTitle} numberOfLines={2}>
                  {t('recipes.fromInventoryOption', { defaultValue: 'Aus Inventarliste' })}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setShowAddRawMaterialModal(true)}
                style={({ pressed }) => [styles.sourceCategoryCardAlt, pressed && styles.pressed]}
              >
                <View style={styles.sourceIconBadgeAlt}>
                  <VectorIcon name="PackagePlus" size={16} color="#047857" />
                </View>
                <Text style={styles.sourceCategoryTitleAlt} numberOfLines={2}>
                  {t('recipes.createNewProductOption', { defaultValue: 'Neues Produkt anlegen' })}
                </Text>
              </Pressable>
            </View>

            {/* Ingredients Draft List */}
            {ingredients.length === 0 ? (
              <View style={styles.noIngredientsBox}>
                <Text style={styles.noIngredientsText}>
                  {t('recipes.noIngredientsYet')}
                </Text>
              </View>
            ) : (
              ingredients.map((ing, idx) => {
                const stock = ing.availableStock ?? 0;
                const isOutOfStock = stock <= 0;
                const isLowStock = stock > 0 && stock <= 2;

                return (
                  <View key={ing.id} style={styles.ingredientDraftCard}>
                    {/* Top Row: Item Selector & Remove */}
                    <View style={styles.ingredientCardTop}>
                      <Pressable
                        onPress={() => {
                          setPickerRowWasNew(false);
                          setPickerTargetRowId(ing.id);
                        }}
                        style={styles.ingredientSelector}
                      >
                        <View style={styles.selectorLeft}>
                          <Text
                            style={[
                              styles.selectorText,
                              !ing.itemName && { color: Colors.neutral.textTertiary },
                            ]}
                          >
                            {ing.itemName || t('recipes.selectIngredient')}
                          </Text>
                          {ing.itemSku ? (
                            <Text style={styles.selectorSku}>SKU: {ing.itemSku}</Text>
                          ) : null}
                        </View>
                        <VectorIcon name="ChevronDown" size={16} color={Colors.neutral.textSecondary} />
                      </Pressable>

                      <Pressable
                        onPress={() => removeIngredientRow(ing.id)}
                        style={styles.removeIngBtn}
                        hitSlop={8}
                      >
                        <VectorIcon name="Trash2" size={16} color={Colors.critical.main} />
                      </Pressable>
                    </View>

                    {/* Stock Availability Badge for Selected Ingredient */}
                    {ing.itemId ? (
                      <View style={styles.ingredientStockInfo}>
                        {isOutOfStock ? (
                          <View style={styles.stockOutOfStockBadge}>
                            <VectorIcon name="AlertCircle" size={12} color={Colors.critical.main} />
                            <Text style={styles.stockOutOfStockText}>
                              {t('recipes.outOfStock', { unit: ing.inventoryUnit || ing.unit })}
                            </Text>
                          </View>
                        ) : isLowStock ? (
                          <View style={styles.stockLowStockBadge}>
                            <VectorIcon name="AlertTriangle" size={12} color={Colors.warning.dark} />
                            <Text style={styles.stockLowStockText}>
                              {t('recipes.lowStock', {
                                qty: formatNumber(stock),
                                unit: ing.inventoryUnit || ing.unit,
                              })}
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.stockInStockBadge}>
                            <VectorIcon name="CheckCircle" size={12} color={Colors.brand.primary} />
                            <Text style={styles.stockInStockText}>
                              {t('recipes.inStock', {
                                qty: formatNumber(stock),
                                unit: ing.inventoryUnit || ing.unit,
                              })}
                            </Text>
                          </View>
                        )}

                        {ing.costPerUnit > 0 && (
                          <Text style={styles.unitCostText}>
                            {formatCurrency(ing.costPerUnit)} / {ing.inventoryUnit || ing.unit}
                          </Text>
                        )}
                      </View>
                    ) : null}

                    {/* Row 1: Quantity & Selectable Unit (kg, g, L, cl, ml, etc.) */}
                    <View style={styles.ingredientRowInputs}>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={styles.subInputLabel}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {t('recipes.qtyPerServing')}
                        </Text>
                        <TextInput
                          style={styles.subInput}
                          keyboardType="decimal-pad"
                          placeholder="0.00"
                          value={ing.quantity}
                          onChangeText={(v) => updateIngredientRow(ing.id, { quantity: v })}
                          autoComplete="off"
                          textContentType="none"
                          importantForAutofill="no"
                        />
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text
                          style={styles.subInputLabel}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {t('common.unit')}
                        </Text>
                        <Pressable
                          onPress={() => setUnitPickerRowId(ing.id)}
                          style={({ pressed }) => [
                            styles.unitSelectBtn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={styles.unitSelectText} numberOfLines={1}>
                            {ing.unit}
                          </Text>
                          <VectorIcon
                            name="ChevronDown"
                            size={14}
                            color={Colors.neutral.textSecondary}
                          />
                        </Pressable>
                      </View>
                    </View>

                    {/* Row 2: Shrinkage / Waste % AND Cooking Loss % */}
                    <View style={styles.ingredientRowInputs}>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={styles.subInputLabel}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {t('recipes.wastePercentage')}
                        </Text>
                        <TextInput
                          style={styles.subInput}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          value={ing.wastePercentage}
                          onChangeText={(v) => updateIngredientRow(ing.id, { wastePercentage: v })}
                          autoComplete="off"
                          textContentType="none"
                          importantForAutofill="no"
                        />
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text
                          style={styles.subInputLabel}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {t('recipes.cookingLossPercentage', { defaultValue: 'Garverlust %' })}
                        </Text>
                        <TextInput
                          style={styles.subInput}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          value={ing.cookingLossPercentage}
                          onChangeText={(v) =>
                            updateIngredientRow(ing.id, { cookingLossPercentage: v })
                          }
                          autoComplete="off"
                          textContentType="none"
                          importantForAutofill="no"
                        />
                      </View>
                    </View>
                  </View>
                );
              })
            )}

            {/* "+ Add Ingredient" Row Button */}
            <Pressable
              onPress={() => addIngredientRow()}
              style={({ pressed }) => [styles.addIngredientRowBtn, pressed && styles.pressed]}
            >
              <VectorIcon name="Plus" size={16} color={Colors.brand.primary} />
              <Text style={styles.addIngredientRowText}>{t('recipes.addIngredient')}</Text>
            </Pressable>
          </Card>

          {/* ── 3. Bottom Create Button ── */}
          <Pressable
            onPress={handleSaveRecipe}
            disabled={saving}
            style={({ pressed }) => [
              styles.createSubmitBtn,
              saving && styles.btnDisabled,
              pressed && styles.pressed,
            ]}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <VectorIcon name="Check" size={18} color="#ffffff" />
                <Text style={styles.createSubmitText}>{t('recipes.newRecipe')}</Text>
              </>
            )}
          </Pressable>
        </ScrollView>

        {/* ── Category Picker Modal ── */}
        <Modal
          visible={showCategoryPicker}
          transparent
          animationType="fade"
          onRequestClose={() => setShowCategoryPicker(false)}
        >
          <Pressable
            style={styles.modalOverlay}
            onPress={() => setShowCategoryPicker(false)}
          >
            <View style={styles.categoryPickerModal}>
              <Text style={styles.categoryPickerTitle}>{t('upperGroups.label')}</Text>

              {/* Custom Upper Group Creator inside Recipe Category Picker */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: Spacing.sm }}>
                <TextInput
                  value={customGroupInput}
                  onChangeText={setCustomGroupInput}
                  placeholder={t('itemModal.newGroupInputPlaceholder')}
                  placeholderTextColor={Colors.neutral.textTertiary}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  style={[styles.textInput, { flex: 1, height: 38 }]}
                />
                <Pressable
                  onPress={async () => {
                    const trimmed = customGroupInput.trim();
                    if (!trimmed) return;
                    await upperGroupService.addCustomGroup(trimmed, 'drinks', 'Coffee');
                    setCategory(trimmed);
                    setCustomGroupInput('');
                    setShowCategoryPicker(false);
                  }}
                  style={{
                    backgroundColor: Colors.brand.primary,
                    paddingHorizontal: 12,
                    borderRadius: Radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>
                    {t('itemModal.createGroupBtn')}
                  </Text>
                </Pressable>
              </View>

              <ScrollView style={{ maxHeight: 380 }}>
                {customUpperGroups.filter((g) => g.isCustom).length > 0 && (
                  <>
                    <Text style={styles.categoryGroupHeader}>{t('upperGroups.customBadge')}</Text>
                    {customUpperGroups
                      .filter((g) => g.isCustom)
                      .map((g) => {
                        const label = g.labels.de || g.labels.en;
                        return (
                          <Pressable
                            key={g.id}
                            onPress={() => {
                              setCategory(label);
                              setShowCategoryPicker(false);
                            }}
                            style={[
                              styles.categoryOption,
                              category === label && styles.categoryOptionSelected,
                            ]}
                          >
                            <Text
                              style={[
                                styles.categoryOptionText,
                                category === label && styles.categoryOptionTextSelected,
                              ]}
                            >
                              {label}
                            </Text>
                            {category === label && (
                              <VectorIcon name="Check" size={16} color={Colors.brand.primary} />
                            )}
                          </Pressable>
                        );
                      })}
                  </>
                )}
                <Text style={styles.categoryGroupHeader}>{t('recipes.drinks')}</Text>
                {DRINK_CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat}
                    onPress={() => {
                      setCategory(cat);
                      setShowCategoryPicker(false);
                    }}
                    style={[
                      styles.categoryOption,
                      category === cat && styles.categoryOptionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryOptionText,
                        category === cat && styles.categoryOptionTextSelected,
                      ]}
                    >
                      {cat}
                    </Text>
                    {category === cat && (
                      <VectorIcon name="Check" size={16} color={Colors.brand.primary} />
                    )}
                  </Pressable>
                ))}

                <Text style={[styles.categoryGroupHeader, { marginTop: Spacing.md }]}>
                  {t('recipes.food')}
                </Text>
                {FOOD_CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat}
                    onPress={() => {
                      setCategory(cat);
                      setShowCategoryPicker(false);
                    }}
                    style={[
                      styles.categoryOption,
                      category === cat && styles.categoryOptionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryOptionText,
                        category === cat && styles.categoryOptionTextSelected,
                      ]}
                    >
                      {cat}
                    </Text>
                    {category === cat && (
                      <VectorIcon name="Check" size={16} color={Colors.brand.primary} />
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </Pressable>
        </Modal>

        {/* ── Inventory Item Picker Modal ── */}
        <Modal
          visible={!!pickerTargetRowId}
          transparent
          animationType="slide"
          onRequestClose={handleCloseItemPicker}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.itemPickerModal}>
              <View style={styles.itemPickerHeader}>
                <Text style={styles.itemPickerTitle}>{t('recipes.selectIngredient')}</Text>
                <Pressable onPress={handleCloseItemPicker} hitSlop={8}>
                  <VectorIcon name="X" size={20} color={Colors.neutral.textSecondary} />
                </Pressable>
              </View>

              {/* Search */}
              <View style={styles.pickerSearchBox}>
                <VectorIcon name="Search" size={16} color={Colors.neutral.textTertiary} />
                <TextInput
                  style={styles.pickerSearchInput}
                  placeholder="Search raw materials, SKUs..."
                  value={itemSearch}
                  onChangeText={setItemSearch}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                />
              </View>

              {/* Quick Add Raw Material Button in Picker (closes picker first so iOS presents modal cleanly) */}
              <Pressable
                onPress={() => {
                  const rowId = pickerTargetRowId;
                  setPendingNewMaterialRowId(rowId);
                  setPickerRowWasNew(false);
                  setPickerTargetRowId(null);
                  if (Platform.OS === 'ios') {
                    setTimeout(() => setShowAddRawMaterialModal(true), 320);
                  } else {
                    setShowAddRawMaterialModal(true);
                  }
                }}
                style={styles.pickerAddNewBtn}
              >
                <VectorIcon name="Plus" size={16} color={Colors.brand.primary} />
                <Text style={styles.pickerAddNewText}>
                  {t('recipes.addNewRawMaterial')}
                </Text>
              </Pressable>

              {/* Items List with Live In-Stock Quantities */}
              <ScrollView style={styles.pickerItemsList}>
                {filteredInventory.map((item) => {
                  const alreadyAdded = selectedItemIds.has(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => handleSelectInventoryItem(item)}
                      style={[
                        styles.pickerItemRow,
                        alreadyAdded && { opacity: 0.6 },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.pickerItemName}>{item.name}</Text>
                          {alreadyAdded && (
                            <VectorIcon name="CheckCircle" size={13} color={Colors.brand.primary} />
                          )}
                        </View>
                        <Text style={styles.pickerItemSub}>
                          SKU: {item.sku} · {item.category}
                        </Text>
                      </View>

                      <View style={styles.pickerItemRight}>
                        <Text
                          style={[
                            styles.pickerStockText,
                            item.physicalStock <= 0
                              ? { color: Colors.critical.main }
                              : { color: Colors.brand.primary },
                          ]}
                        >
                          {formatNumber(item.physicalStock)} {item.unit}
                        </Text>
                        <Text style={styles.pickerCostText}>
                          {formatCurrency(item.costPerUnit || 0)}/{item.unit}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* ── Unit Picker Modal (kg, g, L, cl, ml, pcs, bottle, etc.) ── */}
        <Modal
          visible={!!unitPickerRowId}
          transparent
          animationType="fade"
          onRequestClose={() => setUnitPickerRowId(null)}
        >
          <Pressable
            style={styles.modalOverlay}
            onPress={() => setUnitPickerRowId(null)}
          >
            <Pressable
              style={styles.unitPickerModal}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.itemPickerHeader}>
                <Text style={styles.itemPickerTitle}>
                  {t('recipes.selectUnit', { defaultValue: 'Einheit wählen' })}
                </Text>
                <Pressable onPress={() => setUnitPickerRowId(null)} hitSlop={8}>
                  <VectorIcon name="X" size={18} color={Colors.neutral.textSecondary} />
                </Pressable>
              </View>

              <View style={styles.unitGrid}>
                {availableUnits.map((u) => {
                  const targetRow = ingredients.find((r) => r.id === unitPickerRowId);
                  const active = targetRow?.unit === u;
                  return (
                    <Pressable
                      key={u}
                      onPress={() => {
                        if (unitPickerRowId) {
                          updateIngredientRow(unitPickerRowId, { unit: u });
                        }
                        setUnitPickerRowId(null);
                      }}
                      style={[
                        styles.unitPickerChip,
                        active && styles.unitPickerChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.unitPickerChipText,
                          active && styles.unitPickerChipTextActive,
                        ]}
                      >
                        {u}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>
          </Pressable>
        </Modal>

        {/* ── Inline Add Raw Material Modal ── */}
        <AddEditInventoryModal
          visible={showAddRawMaterialModal}
          onClose={() => {
            setShowAddRawMaterialModal(false);
            setPendingNewMaterialRowId(null);
          }}
          onSuccess={handleRawMaterialCreated}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  saveHeaderBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
  },
  saveHeaderText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  formCard: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cardHeaderTitle: {
    ...Typography.sectionHeader,
    fontSize: 15,
    color: Colors.neutral.textPrimary,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  requiredStar: {
    color: Colors.critical.main,
  },
  textInput: {
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm,
    fontSize: 14,
    color: Colors.neutral.textPrimary,
  },
  inputHint: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
    marginTop: 2,
  },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm + 2,
  },
  selectBtnText: {
    fontSize: 14,
    color: Colors.neutral.textPrimary,
    fontWeight: '500',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
  },
  toggleLeft: {
    flex: 1,
    marginRight: Spacing.md,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  toggleSub: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
    marginTop: 2,
  },
  ingredientsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  costEstimateText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.primary,
    marginTop: 2,
  },
  addRawMaterialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    maxWidth: '52%',
    gap: 4,
    backgroundColor: Colors.brand.subtle,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  addRawMaterialBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  newRawMaterialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.borderLight,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    gap: Spacing.sm,
  },
  newRawMaterialTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  newRawMaterialDesc: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    marginTop: 1,
  },
  bannerActionBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.sm,
  },
  bannerActionBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  noIngredientsBox: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
  },
  noIngredientsText: {
    fontSize: 13,
    color: Colors.neutral.textTertiary,
    textAlign: 'center',
  },
  ingredientDraftCard: {
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    gap: Spacing.xs,
  },
  ingredientCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  ingredientSelector: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.borderLight,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
  },
  selectorLeft: {
    flex: 1,
  },
  selectorText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  selectorSku: {
    fontSize: 10,
    color: Colors.neutral.textTertiary,
  },
  removeIngBtn: {
    padding: 6,
  },
  ingredientStockInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  stockInStockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.brand.subtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  stockInStockText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.brand.primary,
  },
  stockLowStockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.warning.subtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  stockLowStockText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.warning.dark,
  },
  stockOutOfStockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.critical.subtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  stockOutOfStockText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.critical.main,
  },
  unitCostText: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    fontWeight: '500',
  },
  ingredientRowInputs: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.xs,
    marginTop: 4,
  },
  subInputLabel: {
    fontSize: 10,
    color: Colors.neutral.textTertiary,
    marginBottom: 4,
  },
  subInput: {
    height: 38,
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.borderLight,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.xs + 2,
    paddingVertical: 0,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  unitBadge: {
    height: 38,
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.borderLight,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.xs + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitSelectBtn: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.neutral.card,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
  },
  unitSelectText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  ingredientSourceGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  sourceCategoryCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  sourceCategoryCardAlt: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  sourceIconBadge: {
    width: 30,
    height: 30,
    borderRadius: Radius.md,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceIconBadgeAlt: {
    width: 30,
    height: 30,
    borderRadius: Radius.md,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceCategoryTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  sourceCategoryTitleAlt: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  unitPickerModal: {
    backgroundColor: Colors.neutral.card,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    gap: Spacing.md,
    ...Shadows.modal,
  },
  unitGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
  },
  unitPickerChip: {
    minWidth: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.lg,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitPickerChipActive: {
    backgroundColor: Colors.brand.primary,
    borderColor: Colors.brand.primary,
  },
  unitPickerChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  unitPickerChipTextActive: {
    color: '#ffffff',
  },
  unitText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  addIngredientRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.brand.primary,
    borderStyle: 'dashed',
    borderRadius: Radius.lg,
    gap: 6,
    marginTop: Spacing.xs,
  },
  addIngredientRowText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.brand.primary,
  },
  createSubmitBtn: {
    flexDirection: 'row',
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.xl,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...Shadows.card,
  },
  createSubmitText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  categoryPickerModal: {
    backgroundColor: Colors.neutral.card,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    maxHeight: 480,
    ...Shadows.modal,
  },
  categoryPickerTitle: {
    ...Typography.sectionHeader,
    fontSize: 16,
    color: Colors.neutral.textPrimary,
    marginBottom: Spacing.sm,
  },
  categoryGroupHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.neutral.textTertiary,
    textTransform: 'uppercase',
    marginBottom: Spacing.xs,
  },
  categoryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  categoryOptionSelected: {
    backgroundColor: Colors.brand.subtle,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.xs,
  },
  categoryOptionText: {
    fontSize: 14,
    color: Colors.neutral.textPrimary,
  },
  categoryOptionTextSelected: {
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  itemPickerModal: {
    backgroundColor: Colors.neutral.card,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    maxHeight: '80%',
    ...Shadows.modal,
    gap: Spacing.sm,
  },
  itemPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemPickerTitle: {
    ...Typography.sectionHeader,
    fontSize: 16,
    color: Colors.neutral.textPrimary,
  },
  pickerSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral.surface,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    gap: 6,
  },
  pickerSearchInput: {
    flex: 1,
    fontSize: 13,
    color: Colors.neutral.textPrimary,
    paddingVertical: 0,
  },
  pickerAddNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brand.subtle,
    paddingVertical: Spacing.xs + 2,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    gap: 6,
  },
  pickerAddNewText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.primary,
  },
  pickerItemsList: {
    maxHeight: 320,
  },
  pickerItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  pickerItemName: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  pickerItemSub: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
    marginTop: 1,
  },
  pickerItemRight: {
    alignItems: 'flex-end',
  },
  pickerStockText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pickerCostText: {
    fontSize: 10,
    color: Colors.neutral.textTertiary,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.8,
  },
});
