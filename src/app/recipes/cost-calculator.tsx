import { Card } from '@/components/ui/card';
import { VectorIcon } from '@/components/ui/icons';
import { TopBar } from '@/components/ui/top-bar';
import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useI18n } from '@/i18n/I18nContext';
import {
  calculationService,
  computeGastronomyCalculation,
  computeIngredientLineCostBreakdown,
} from '@/services/calculationService';
import { RecipeGroup, recipeGroupService } from '@/services/recipeGroupService';
import { Recipe, recipeService } from '@/services/recipeService';
import { vatSettingsService } from '@/services/vatSettingsService';
import { convertUnitQuantity } from '@/utils/unitConversion';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function CalculationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ recipeId?: string }>();
  const { t, language, currency, currencySymbol, formatCurrency } = useI18n();
  const isDe = language === 'de';

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeGroups, setRecipeGroups] = useState<RecipeGroup[]>([]);
  const [loading, setLoading] = useState(true);

  // Navigation & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(params.recipeId || '');
  const [showIngredientsBreakdown, setShowIngredientsBreakdown] = useState(true);

  // Customer-editable Gastronomy Calculation Inputs (matching client Excel Tabelle1)
  const [overheadPctInput, setOverheadPctInput] = useState<string>('200');
  const [profitPctInput, setProfitPctInput] = useState<string>('30');
  const [servicePctInput, setServicePctInput] = useState<string>('30');
  const [vatPctInput, setVatPctInput] = useState<string>(() =>
    String(vatSettingsService.getDefaultRate(currency))
  );
  const [ticketPriceInput, setTicketPriceInput] = useState<string>('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [list, groups] = await Promise.all([
        recipeService.getRecipes(),
        recipeGroupService.getAllGroups(),
        vatSettingsService.load(currency),
      ]);
      setRecipes(list);
      setRecipeGroups(groups);
      if (params.recipeId && list.some((r) => r.id === params.recipeId)) {
        setSelectedRecipeId(params.recipeId);
      } else if (!selectedRecipeId && list.length > 0) {
        setSelectedRecipeId(list[0].id);
      }
    } catch {
      // safe fallback
    } finally {
      setLoading(false);
    }
  }, [currency, params.recipeId]);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  // Active recipe prefers explicit user selection, falling back to deep-link param or first recipe
  const effectiveRecipeId = selectedRecipeId || params.recipeId || recipes[0]?.id || '';

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === effectiveRecipeId) || null,
    [recipes, effectiveRecipeId]
  );

  // Load saved calculation parameters when active recipe changes
  useEffect(() => {
    let active = true;
    async function loadParams() {
      if (!selectedRecipe) return;
      const defaultVat = vatSettingsService.getDefaultRate(currency);
      const stored = await calculationService.getForRecipe(selectedRecipe.id, defaultVat);
      if (!active) return;
      setOverheadPctInput(String(stored.overheadPct));
      setProfitPctInput(String(stored.profitPct));
      setServicePctInput(String(stored.servicePct));
      setVatPctInput(String(stored.vatPct));
      setTicketPriceInput(
        stored.ticketPrice !== undefined && stored.ticketPrice !== null
          ? stored.ticketPrice.toFixed(2)
          : ''
      );
    }
    void loadParams();
    return () => {
      active = false;
    };
  }, [selectedRecipe?.id, currency]);

  // Hierarchical Category Browser helpers (e.g. Kitchen > Hot Kitchen > Pasta > Spaghetti Bolognese)
  const breadcrumbAncestors = useMemo(() => {
    void recipeGroups;
    if (!selectedGroupId) return [];
    return recipeGroupService.getAncestors(selectedGroupId);
  }, [selectedGroupId, recipeGroups]);

  const currentFolderChildren = useMemo(() => {
    void recipeGroups;
    return recipeGroupService.getChildGroups(selectedGroupId);
  }, [selectedGroupId, recipeGroups]);

  // Search by dish code OR dish name OR category path
  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      if (q) {
        const codeMatch = (r.code || '').toLowerCase().includes(q);
        const nameMatch = (r.name || '').toLowerCase().includes(q);
        const catPath = recipeGroupService.getGroupPath(r.category || '', language).toLowerCase();
        const catMatch = (r.category || '').toLowerCase().includes(q) || catPath.includes(q);
        return codeMatch || nameMatch || catMatch;
      }
      if (!selectedGroupId) return true;
      return recipeGroupService.matchesGroup(r.category || '', selectedGroupId);
    });
  }, [recipes, searchQuery, selectedGroupId, language]);

  // Ingredient food-cost breakdown matching Excel rows 5–11
  const ingredientBreakdowns = useMemo(() => {
    if (!selectedRecipe) return [];
    return (selectedRecipe.ingredients || []).map((ing) => {
      const qty = Number(ing.quantity || 0);
      const invUnit = ing.inventoryUnit || ing.unit;
      const convertedQty = convertUnitQuantity(qty, ing.unit, invUnit);
      const unitCost = Number(ing.costPerUnit || 0);
      const wastePct = Number(ing.wastePercentage || 0);
      const cookPct = Number(ing.cookingLossPercentage || 0);
      const bd = computeIngredientLineCostBreakdown(convertedQty, unitCost, wastePct, cookPct);
      return {
        ...ing,
        unitCost,
        wastePct,
        cookPct,
        ...bd,
      };
    });
  }, [selectedRecipe]);

  const foodCostPerPortion = useMemo(() => {
    if (!selectedRecipe) return 0;
    const yieldNum = Math.max(1, Number(selectedRecipe.portionYield || 1));
    if (ingredientBreakdowns.length > 0) {
      const total = ingredientBreakdowns.reduce((sum, b) => sum + b.totalLineCost, 0);
      return total / yieldNum;
    }
    return Number(selectedRecipe.costPerPortion || 0);
  }, [selectedRecipe, ingredientBreakdowns]);

  const sanitizeDecimalInput = (text: string) => text.replace(/[^0-9.,]/g, '');
  const parsePct = (raw: string, fallback: number = 0): number => {
    const v = parseFloat((raw || '').replace(',', '.'));
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };

  const overheadPct = parsePct(overheadPctInput, 0);
  const profitPct = parsePct(profitPctInput, 0);
  const servicePct = parsePct(servicePctInput, 0);
  const vatPct = parsePct(vatPctInput, 0);
  const parsedTicket =
    ticketPriceInput.trim() !== ''
      ? parseFloat(ticketPriceInput.replace(',', '.'))
      : null;

  const calc = useMemo(
    () =>
      computeGastronomyCalculation(foodCostPerPortion, {
        overheadPct,
        profitPct,
        servicePct,
        vatPct,
        ticketPrice: parsedTicket !== null && Number.isFinite(parsedTicket) ? parsedTicket : null,
      }),
    [foodCostPerPortion, overheadPct, profitPct, servicePct, vatPct, parsedTicket]
  );

  const handleSaveCalculation = async (asDefaults: boolean = false) => {
    if (!selectedRecipe) return;
    await calculationService.saveForRecipe(
      selectedRecipe.id,
      {
        overheadPct,
        profitPct,
        servicePct,
        vatPct,
        ticketPrice:
          parsedTicket !== null && Number.isFinite(parsedTicket)
            ? parsedTicket
            : calc.suggestedTicketPrice,
      },
      asDefaults
    );
    if (ticketPriceInput.trim() === '' && calc.suggestedTicketPrice > 0) {
      setTicketPriceInput(calc.suggestedTicketPrice.toFixed(2));
    }
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 1800);
  };

  const selectedPath = selectedRecipe?.category
    ? recipeGroupService.getGroupPath(selectedRecipe.category, language)
    : '';

  return (
    <View style={[styles.screen, { backgroundColor: Colors.neutral.surface }]}>
      <TopBar
        title={t('recipeTools.title')}
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 80 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── 1. Search by Dish Code or Dish Name ── */}
        <Card style={styles.browserCard}>
          <View style={styles.searchWrapper}>
            <VectorIcon name="Search" size={16} color={Colors.neutral.textTertiary} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={
                isDe
                  ? 'Nach Gericht-Code (z. B. REC-001) oder Name suchen...'
                  : 'Search by dish code (e.g. REC-001) or dish name...'
              }
              placeholderTextColor={Colors.neutral.textTertiary}
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
              importantForAutofill="no"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <VectorIcon name="X" size={15} color={Colors.neutral.textTertiary} />
              </Pressable>
            )}
          </View>

          {/* ── 2. Category Hierarchy Drill-Down (e.g. Kitchen > Hot Kitchen > Pasta) ── */}
          {!searchQuery.trim() && (
            <View style={styles.hierarchyBox}>
              <View style={styles.breadcrumbRow}>
                <Pressable
                  onPress={() => setSelectedGroupId(null)}
                  style={styles.breadcrumbItem}
                >
                  <VectorIcon name="FolderOpen" size={12} color={Colors.brand.primary} />
                  <Text
                    style={[
                      styles.breadcrumbText,
                      !selectedGroupId && styles.breadcrumbActive,
                    ]}
                  >
                    {isDe ? 'Alle Kategorien' : 'All Categories'}
                  </Text>
                </Pressable>

                {breadcrumbAncestors.map((anc, idx) => {
                  const isLast = idx === breadcrumbAncestors.length - 1;
                  return (
                    <React.Fragment key={anc.id}>
                      <VectorIcon name="ChevronRight" size={12} color={Colors.neutral.textTertiary} />
                      <Pressable onPress={() => setSelectedGroupId(anc.id)}>
                        <Text
                          style={[
                            styles.breadcrumbText,
                            isLast && styles.breadcrumbActive,
                          ]}
                        >
                          {recipeGroupService.getGroupLabel(anc, language)}
                        </Text>
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </View>

              {currentFolderChildren.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
                  {currentFolderChildren.map((folder) => {
                    const countInFolder = recipes.filter((r) =>
                      recipeGroupService.matchesGroup(r.category || '', folder.id)
                    ).length;
                    const hasSub = recipeGroupService.getChildGroups(folder.id).length > 0;
                    return (
                      <Pressable
                        key={folder.id}
                        onPress={() => setSelectedGroupId(folder.id)}
                        style={styles.folderChip}
                      >
                        <VectorIcon
                          name={hasSub ? 'FolderOpen' : 'Folder'}
                          size={12}
                          color={Colors.brand.dark}
                        />
                        <Text style={styles.folderChipText}>
                          {recipeGroupService.getGroupLabel(folder, language)}
                        </Text>
                        <Text style={styles.folderChipCount}>{countInFolder}</Text>
                        <VectorIcon name="ChevronRight" size={11} color={Colors.neutral.textTertiary} />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          )}

          {/* ── 3. Matching Dishes Selector ── */}
          <Text style={styles.subSectionLabel}>
            {searchQuery.trim()
              ? isDe
                ? `Suchergebnisse (${filteredRecipes.length})`
                : `Search Results (${filteredRecipes.length})`
              : isDe
              ? `Gerichte (${filteredRecipes.length})`
              : `Dishes (${filteredRecipes.length})`}
          </Text>

          {loading ? (
            <ActivityIndicator size="small" color={Colors.brand.primary} style={{ marginVertical: 10 }} />
          ) : filteredRecipes.length === 0 ? (
            <Text style={styles.emptyDishesText}>
              {isDe
                ? 'Keine passenden Gerichte gefunden.'
                : 'No matching dishes found.'}
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {filteredRecipes.map((r) => {
                const isSelected = selectedRecipe?.id === r.id;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => setSelectedRecipeId(r.id)}
                    style={[
                      styles.dishChip,
                      isSelected && styles.dishChipActive,
                    ]}
                  >
                    {isSelected && (
                      <VectorIcon name="Check" size={12} color="#FFFFFF" strokeWidth={2.5} />
                    )}
                    <Text
                      style={[
                        styles.dishChipText,
                        isSelected && styles.dishChipTextActive,
                      ]}
                    >
                      {r.name}
                    </Text>
                    {r.code ? (
                      <Text
                        style={[
                          styles.dishChipCode,
                          isSelected && styles.dishChipCodeActive,
                        ]}
                      >
                        #{r.code}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </Card>

        {/* ── 4. Active Dish Header & Ingredient Food Cost Breakdown ── */}
        {selectedRecipe ? (
          <>
            <Card style={styles.dishCard}>
              <View style={styles.dishTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dishTitle}>{selectedRecipe.name}</Text>
                  <Text style={styles.dishMeta}>
                    {selectedPath ? `${selectedPath}` : ''}
                    {selectedRecipe.code ? ` · #${selectedRecipe.code}` : ''}
                  </Text>
                </View>

                <Pressable
                  onPress={() => router.push(`/recipes/${selectedRecipe.id}` as any)}
                  style={styles.viewRecipePill}
                >
                  <Text style={styles.viewRecipePillText}>
                    {isDe ? 'Rezept' : 'Recipe'}
                  </Text>
                  <VectorIcon name="ChevronRight" size={13} color={Colors.brand.dark} />
                </Pressable>
              </View>

              {/* Toggleable Ingredient Breakdown (mirrors Excel rows 5–11) */}
              <Pressable
                onPress={() => setShowIngredientsBreakdown((prev) => !prev)}
                style={styles.breakdownToggle}
              >
                <Text style={styles.breakdownToggleText}>
                  {isDe
                    ? `Wareneinsatz-Aufschlüsselung (${ingredientBreakdowns.length} Zutaten)`
                    : `Food Cost Breakdown (${ingredientBreakdowns.length} ingredients)`}
                </Text>
                <VectorIcon
                  name={showIngredientsBreakdown ? 'ChevronUp' : 'ChevronDown'}
                  size={15}
                  color={Colors.neutral.textSecondary}
                />
              </Pressable>

              {showIngredientsBreakdown && ingredientBreakdowns.length > 0 && (
                <View style={styles.breakdownList}>
                  {ingredientBreakdowns.map((ing, idx) => (
                    <View key={ing.id || idx} style={styles.breakdownItemBlock}>
                      <View style={styles.breakdownRow}>
                        <Text style={styles.breakdownName} numberOfLines={1}>
                          {ing.itemName} ({ing.quantity} {ing.unit})
                        </Text>
                        <Text style={styles.breakdownUnitPrice}>
                          {formatCurrency(ing.unitCost)}/{ing.inventoryUnit || ing.unit}
                        </Text>
                        <Text style={styles.breakdownAmount}>
                          {formatCurrency(ing.baseCost)}
                        </Text>
                      </View>

                      {ing.wastePct > 0 && (
                        <View style={styles.breakdownSubRow}>
                          <Text style={styles.breakdownSubLabel}>
                            + {isDe ? 'Rüstverlust / Abschnitt' : 'Trimmings'} ({ing.wastePct}%)
                          </Text>
                          <Text style={styles.breakdownSubDelta}>
                            +{formatCurrency(ing.trimmingsCost)}
                          </Text>
                          <Text style={styles.breakdownSubRunning}>
                            {formatCurrency(ing.afterTrimmings)}
                          </Text>
                        </View>
                      )}

                      {ing.cookPct > 0 && (
                        <View style={styles.breakdownSubRow}>
                          <Text style={styles.breakdownSubLabel}>
                            + {isDe ? 'Garverlust' : 'Cooking loss'} ({ing.cookPct}%)
                          </Text>
                          <Text style={styles.breakdownSubDelta}>
                            +{formatCurrency(ing.cookingLossCost)}
                          </Text>
                          <Text style={styles.breakdownSubRunning}>
                            {formatCurrency(ing.totalLineCost)}
                          </Text>
                        </View>
                      )}
                    </View>
                  ))}

                  <View style={styles.breakdownTotalRow}>
                    <Text style={styles.breakdownTotalLabel}>
                      {isDe
                        ? `Total Wareneinsatz${(selectedRecipe.portionYield || 1) > 1 ? ` (÷ ${selectedRecipe.portionYield} Port.)` : ''}`
                        : `Total Food Cost${(selectedRecipe.portionYield || 1) > 1 ? ` (÷ ${selectedRecipe.portionYield} portions)` : ''}`}
                    </Text>
                    <Text style={styles.breakdownTotalVal}>
                      {formatCurrency(foodCostPerPortion)}
                    </Text>
                  </View>
                </View>
              )}
            </Card>

            {/* ── 5. Progressive Gastronomy Price Calculation Table (Exact Excel Formula) ── */}
            <Card style={styles.calcTableCard}>
              <View style={styles.calcHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.calcCardTitle}>
                    {isDe ? 'Verkaufspreis-Kalkulation' : 'Price Calculation'}
                  </Text>
                  <Text style={styles.calcCardSub}>
                    {isDe
                      ? 'Gelbe Felder können individuell angepasst werden'
                      : 'Highlighted fields can be entered by the customer'}
                  </Text>
                </View>
              </View>

              {/* Column Header */}
              <View style={styles.tableHeadRow}>
                <Text style={[styles.tableHeadText, { flex: 1.8 }]}>
                  {isDe ? 'Position' : 'Line Item'}
                </Text>
                <Text style={[styles.tableHeadText, { width: 82, textAlign: 'right' }]}>
                  %
                </Text>
                <Text style={[styles.tableHeadText, { width: 96, textAlign: 'right' }]}>
                  {currencySymbol}
                </Text>
              </View>

              {/* Row 13: Cost of goods sold (100%) */}
              <View style={styles.tableRowHighlight}>
                <View style={{ flex: 1.8 }}>
                  <Text style={styles.rowLabelBold}>
                    {isDe ? 'Wareneinsatz (100%)' : 'Cost of goods sold'}
                  </Text>
                </View>
                <Text style={styles.pctStatic}>100%</Text>
                <Text style={styles.amountBold}>{formatCurrency(calc.costOfGoodsSold)}</Text>
              </View>

              {/* Row 14: Overhead surcharge (customer input %) */}
              <View style={styles.tableRowInput}>
                <View style={{ flex: 2.0, paddingRight: 4 }}>
                  <Text
                    style={styles.rowLabel}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {isDe ? 'Gemeinkostenzuschlag' : 'Overhead surcharge'}
                  </Text>
                  <Text style={styles.rowHint}>
                    {isDe ? 'Kundeneingabe' : 'Customer input'}
                  </Text>
                </View>
                <View style={styles.pctInputBox}>
                  <TextInput
                    style={styles.pctInput}
                    value={overheadPctInput}
                    onChangeText={(v) => setOverheadPctInput(sanitizeDecimalInput(v))}
                    keyboardType="decimal-pad"
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                  />
                  <Text style={styles.pctSuffix}>%</Text>
                </View>
                <Text style={styles.amountMuted}>—</Text>
              </View>

              {/* Row 15: Total cost (cost price) = 100 + overhead% */}
              <View style={styles.tableRowSubtotal}>
                <Text style={[styles.rowLabelBold, { flex: 2.0, paddingRight: 4 }]}>
                  {isDe ? 'Selbstkosten' : 'Total cost (cost price)'}
                </Text>
                <Text style={styles.pctComputed}>{calc.totalCostPct.toFixed(0)}%</Text>
                <Text style={styles.amountBold}>{formatCurrency(calc.totalCost)}</Text>
              </View>

              {/* Row 16: Profit margin (customer input %) */}
              <View style={styles.tableRowInput}>
                <View style={{ flex: 2.0, paddingRight: 4 }}>
                  <Text style={styles.rowLabel}>
                    {isDe ? 'Gewinnzuschlag' : 'Profit margin'}
                  </Text>
                  <Text style={styles.rowHint}>
                    {isDe ? 'Kundeneingabe' : 'Customer input'}
                  </Text>
                </View>
                <View style={styles.pctInputBox}>
                  <TextInput
                    style={styles.pctInput}
                    value={profitPctInput}
                    onChangeText={(v) => setProfitPctInput(sanitizeDecimalInput(v))}
                    keyboardType="decimal-pad"
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                  />
                  <Text style={styles.pctSuffix}>%</Text>
                </View>
                <Text style={styles.amountMuted}>—</Text>
              </View>

              {/* Row 17: Base price for service charge = 100 + profit% */}
              <View style={styles.tableRowSubtotal}>
                <Text style={[styles.rowLabelBold, { flex: 2.0, paddingRight: 4 }]}>
                  {isDe ? 'Basispreis für Service' : 'Base price for service charge'}
                </Text>
                <Text style={styles.pctComputed}>{calc.basePriceForServicePct.toFixed(0)}%</Text>
                <Text style={styles.amountBold}>{formatCurrency(calc.basePriceForService)}</Text>
              </View>

              {/* Row 18: Service charge (customer input %) */}
              <View style={styles.tableRowInput}>
                <View style={{ flex: 2.0, paddingRight: 4 }}>
                  <Text style={styles.rowLabel}>
                    {isDe ? 'Bedienungszuschlag (Service)' : 'Service charge'}
                  </Text>
                  <Text style={styles.rowHint}>
                    {isDe ? 'Kundeneingabe' : 'Customer input'}
                  </Text>
                </View>
                <View style={styles.pctInputBox}>
                  <TextInput
                    style={styles.pctInput}
                    value={servicePctInput}
                    onChangeText={(v) => setServicePctInput(sanitizeDecimalInput(v))}
                    keyboardType="decimal-pad"
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                  />
                  <Text style={styles.pctSuffix}>%</Text>
                </View>
                <Text style={styles.amountMuted}>—</Text>
              </View>

              {/* Row 19: Net selling price = 100 + service% */}
              <View style={styles.tableRowSubtotal}>
                <Text style={[styles.rowLabelBold, { flex: 2.0, paddingRight: 4 }]}>
                  {isDe ? 'Netto-Verkaufspreis' : 'Net selling price'}
                </Text>
                <Text style={styles.pctComputed}>{calc.netSellingPricePct.toFixed(0)}%</Text>
                <Text style={styles.amountBold}>{formatCurrency(calc.netSellingPrice)}</Text>
              </View>

              {/* Row 20: Value-added tax (VAT) (customer input %) */}
              <View style={styles.tableRowInput}>
                <View style={{ flex: 2.0, paddingRight: 4 }}>
                  <Text style={styles.rowLabel}>
                    {isDe ? 'Mehrwertsteuer (MwSt.)' : 'Value-added tax (VAT)'}
                  </Text>
                  <Text style={styles.rowHint}>
                    {isDe ? 'Kundeneingabe' : 'Customer input'}
                  </Text>
                </View>
                <View style={styles.pctInputBox}>
                  <TextInput
                    style={styles.pctInput}
                    value={vatPctInput}
                    onChangeText={(v) => setVatPctInput(sanitizeDecimalInput(v))}
                    keyboardType="decimal-pad"
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                  />
                  <Text style={styles.pctSuffix}>%</Text>
                </View>
                <Text style={styles.amountMuted}>—</Text>
              </View>

              {/* Row 21: Inclusive price = 100 + VAT% */}
              <View style={styles.tableRowInclusive}>
                <Text style={[styles.rowLabelBold, { flex: 1.8, color: Colors.brand.dark }]}>
                  {isDe ? 'Inklusivpreis (Brutto)' : 'Inclusive price'}
                </Text>
                <Text style={[styles.pctComputed, { color: Colors.brand.dark }]}>
                  {calc.inclusivePricePct.toFixed(2)}%
                </Text>
                <Text style={[styles.amountBold, { color: Colors.brand.dark, fontSize: 15 }]}>
                  {formatCurrency(calc.inclusivePrice)}
                </Text>
              </View>

              {/* Row 22: Calculation factor = Net selling price / COGS */}
              <View style={styles.factorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.factorLabel}>
                    {isDe ? 'Kalkulationsfaktor' : 'Calculation factor'}
                  </Text>
                  <Text style={styles.factorSub}>
                    {isDe
                      ? 'Netto-Verkaufspreis ÷ Wareneinsatz'
                      : 'Net selling price ÷ Cost of goods sold'}
                  </Text>
                </View>
                <View style={styles.factorBadge}>
                  <Text style={styles.factorVal}>{calc.calculationFactor.toFixed(2)}</Text>
                </View>
              </View>

              {/* Row 23: Ticket price (guest-facing menu price) */}
              <View style={styles.ticketPriceBox}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ticketLabel}>
                    {isDe ? 'Kartenpreis (Menüpreis)' : 'Ticket price'}
                  </Text>
                  <Text style={styles.ticketHint}>
                    {isDe
                      ? 'Was darf der Gast auf der Karte sehen?'
                      : 'What is the guest allowed to see?'}
                  </Text>
                </View>

                <View style={styles.ticketInputWrapper}>
                  <Text style={styles.ticketCurr}>{currencySymbol}</Text>
                  <TextInput
                    style={styles.ticketInput}
                    value={ticketPriceInput}
                    onChangeText={(v) => setTicketPriceInput(sanitizeDecimalInput(v))}
                    placeholder={calc.suggestedTicketPrice.toFixed(2)}
                    placeholderTextColor={Colors.neutral.textTertiary}
                    keyboardType="decimal-pad"
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                  />
                </View>
              </View>

              {/* Action Buttons: Save for Dish / Save as Store Defaults */}
              <View style={styles.saveActionsRow}>
                <Pressable
                  onPress={() => handleSaveCalculation(false)}
                  style={({ pressed }) => [styles.savePrimaryBtn, pressed && styles.pressed]}
                >
                  <VectorIcon
                    name={savedFeedback ? 'Check' : 'CheckCircle2'}
                    size={15}
                    color="#FFFFFF"
                  />
                  <Text style={styles.savePrimaryText}>
                    {savedFeedback
                      ? isDe
                        ? 'Gespeichert'
                        : 'Saved'
                      : isDe
                      ? 'Kalkulation speichern'
                      : 'Save Calculation'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleSaveCalculation(true)}
                  style={({ pressed }) => [styles.saveSecondaryBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.saveSecondaryText}>
                    {isDe ? 'Als Standard' : 'Save Defaults'}
                  </Text>
                </Pressable>
              </View>
            </Card>
          </>
        ) : !loading ? (
          <Card style={styles.emptyCard}>
            <VectorIcon name="Calculator" size={32} color={Colors.neutral.textTertiary} />
            <Text style={styles.emptyCardTitle}>
              {isDe ? 'Kein Rezept ausgewählt' : 'No Recipe Selected'}
            </Text>
            <Text style={styles.emptyCardSub}>
              {isDe
                ? 'Wählen Sie oben ein Gericht aus oder suchen Sie über den Gericht-Code.'
                : 'Select a dish above or search by its dish code to calculate pricing.'}
            </Text>
          </Card>
        ) : null}
      </ScrollView>
    </View>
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
  browserCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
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
  hierarchyBox: {
    gap: Spacing.xs,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  breadcrumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  breadcrumbText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textSecondary,
  },
  breadcrumbActive: {
    color: Colors.brand.dark,
    fontWeight: '700',
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  folderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
  },
  folderChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  folderChipCount: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.brand.primary,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  subSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  emptyDishesText: {
    fontSize: 12,
    color: Colors.neutral.textTertiary,
    fontStyle: 'italic',
  },
  dishChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  dishChipActive: {
    backgroundColor: Colors.brand.primary,
    borderColor: Colors.brand.primary,
  },
  dishChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  dishChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dishChipCode: {
    fontSize: 10,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: Colors.neutral.textTertiary,
  },
  dishChipCodeActive: {
    color: 'rgba(255,255,255,0.85)',
  },
  dishCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  dishTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  dishTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.neutral.textPrimary,
  },
  dishMeta: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    marginTop: 2,
  },
  viewRecipePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
  },
  viewRecipePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  breakdownToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral.borderLight,
  },
  breakdownToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
  },
  breakdownList: {
    gap: 6,
    backgroundColor: Colors.neutral.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
  },
  breakdownItemBlock: {
    gap: 2,
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  breakdownName: {
    flex: 1.4,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  breakdownUnitPrice: {
    fontSize: 10,
    color: Colors.neutral.textTertiary,
  },
  breakdownAmount: {
    ...Typography.monoValue,
    width: 72,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  breakdownSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 10,
    gap: 6,
  },
  breakdownSubLabel: {
    flex: 1.4,
    fontSize: 11,
    color: Colors.warning.dark,
  },
  breakdownSubDelta: {
    fontSize: 11,
    color: Colors.warning.dark,
  },
  breakdownSubRunning: {
    ...Typography.monoValue,
    width: 72,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  breakdownTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  breakdownTotalLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.brand.dark,
  },
  breakdownTotalVal: {
    ...Typography.monoValue,
    fontSize: 14,
    fontWeight: '800',
    color: Colors.brand.dark,
  },
  calcTableCard: {
    padding: Spacing.md,
    gap: 6,
  },
  calcHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  calcCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.neutral.textPrimary,
  },
  calcCardSub: {
    fontSize: 11,
    color: Colors.neutral.textSecondary,
    marginTop: 1,
  },
  tableHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.border,
  },
  tableHeadText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.neutral.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tableRowHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral.surface,
  },
  tableRowInput: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: Radius.md,
    backgroundColor: '#fefce8',
    borderWidth: 1,
    borderColor: '#fde047',
  },
  tableRowSubtotal: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral.borderLight,
  },
  tableRowInclusive: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.brand.subtle,
    borderWidth: 1,
    borderColor: Colors.brand.light,
    marginTop: 2,
  },
  rowLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.neutral.textPrimary,
  },
  rowLabelBold: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  rowHint: {
    fontSize: 10,
    color: '#a16207',
  },
  pctStatic: {
    width: 82,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
  },
  pctComputed: {
    width: 82,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
  },
  pctInputBox: {
    width: 82,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#eab308',
    borderRadius: Radius.sm,
    paddingHorizontal: 6,
    height: 34,
  },
  pctInput: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  pctSuffix: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textSecondary,
    marginLeft: 2,
  },
  amountBold: {
    ...Typography.monoValue,
    width: 96,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  amountMuted: {
    width: 96,
    textAlign: 'right',
    fontSize: 13,
    color: Colors.neutral.textTertiary,
  },
  factorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginTop: 4,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
  },
  factorLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  factorSub: {
    fontSize: 11,
    color: Colors.neutral.textTertiary,
  },
  factorBadge: {
    backgroundColor: '#fef9c3',
    borderWidth: 1,
    borderColor: '#facc15',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radius.md,
  },
  factorVal: {
    ...Typography.monoValue,
    fontSize: 16,
    fontWeight: '800',
    color: '#854d0e',
  },
  ticketPriceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.md,
    marginTop: 4,
    borderRadius: Radius.lg,
    backgroundColor: '#064e3b',
  },
  ticketLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  ticketHint: {
    fontSize: 11,
    color: '#a7f3d0',
    marginTop: 2,
  },
  ticketInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.md,
    paddingHorizontal: 10,
    height: 40,
    minWidth: 120,
    gap: 4,
  },
  ticketCurr: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.brand.dark,
  },
  ticketInput: {
    flex: 1,
    ...Typography.monoValue,
    fontSize: 16,
    fontWeight: '800',
    color: Colors.neutral.textPrimary,
    textAlign: 'right',
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  saveActionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  savePrimaryBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.brand.primary,
    borderRadius: Radius.lg,
    paddingVertical: 11,
    ...Shadows.sm,
  },
  savePrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  saveSecondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.neutral.surface,
    borderWidth: 1,
    borderColor: Colors.neutral.border,
    borderRadius: Radius.lg,
    paddingVertical: 11,
  },
  saveSecondaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  emptyCard: {
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  emptyCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.neutral.textPrimary,
  },
  emptyCardSub: {
    fontSize: 12,
    color: Colors.neutral.textSecondary,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
